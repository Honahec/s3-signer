import "server-only";

import type { PoolClient } from "pg";
import { query, withClient, withTransaction } from "@/lib/db";
import { getAppConfig } from "@/lib/env";
import { hasPocketIdAccess, PocketIdLookupError } from "@/lib/pocket-id-access";

type AppConfig = ReturnType<typeof getAppConfig>;
type Account = [issuer: string, clientId: string, ownerSub: string];
type Status = "active" | "pending" | "revoked" | "suspended";
type Access = { session_version: number; status: Status };

export async function lockOidcUser(client: PoolClient, account: Account) {
  await client.query(
    `INSERT INTO oidc_user_access (issuer, client_id, owner_sub)
     VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    account,
  );
  const { rows: [access] } = await client.query<Access>(
    `SELECT session_version, status FROM oidc_user_access
     WHERE issuer = $1 AND client_id = $2 AND owner_sub = $3 FOR UPDATE`,
    account,
  );
  return access;
}

export async function isCurrentSession(account: Account, version: number, displayName: string) {
  const { rows: [access] } = await query<Access & { display_name: string | null }>(
    `SELECT session_version, status, display_name FROM oidc_user_access
     WHERE issuer = $1 AND client_id = $2 AND owner_sub = $3`,
    account,
  );
  if ((access?.session_version ?? 0) !== version || (access && access.status !== "active")) {
    return false;
  }
  if (access?.display_name) return true;

  // Add users with sessions from before the sharing directory was introduced.
  const result = await query(
    `INSERT INTO oidc_user_access (issuer, client_id, owner_sub, display_name)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (issuer, client_id, owner_sub) DO UPDATE
       SET display_name = COALESCE(oidc_user_access.display_name, EXCLUDED.display_name)
       WHERE oidc_user_access.status = 'active' AND oidc_user_access.session_version = $5`,
    [...account, displayName, version],
  );
  return Boolean(result.rowCount);
}

async function setStatus(client: PoolClient, account: Account, status: Status, endSessions: boolean) {
  await client.query(
    `UPDATE oidc_user_access SET status = $4, session_version = session_version + $5
     WHERE issuer = $1 AND client_id = $2 AND owner_sub = $3`,
    [...account, status, endSessions ? 1 : 0],
  );
}

async function revokeOwnerKeys(client: PoolClient, ownerSub: string) {
  const result = await client.query(
    "UPDATE api_keys SET revoked_at = now() WHERE owner_sub = $1 AND revoked_at IS NULL",
    [ownerSub],
  );
  return result.rowCount ?? 0;
}

export async function startOidcSession(config: AppConfig, ownerSub: string, displayName: string) {
  const account: Account = [config.oidcIssuer, config.oidcClientId, ownerSub];
  return withTransaction(async (client) => {
    const access = await lockOidcUser(client, account);
    if (access.status === "suspended") return null;
    if (access.status !== "active") {
      if (config.pocketIdApiKey && !(await hasPocketIdAccess(config, ownerSub))) return null;
    }
    await client.query(
      `UPDATE oidc_user_access SET status = 'active', display_name = $4
       WHERE issuer = $1 AND client_id = $2 AND owner_sub = $3`,
      [...account, displayName],
    );
    return access.session_version;
  });
}

async function reconcileOwner(
  client: PoolClient,
  config: AppConfig,
  account: Account,
  status: Status,
  receivedLogout: boolean,
) {
  if (status === "suspended" || status === "revoked") return true;
  let allowed: boolean;
  try {
    allowed = await hasPocketIdAccess(config, account[2]);
  } catch (error) {
    if (!(error instanceof PocketIdLookupError)) throw error;
    if (receivedLogout) await setStatus(client, account, "pending", true);
    console.warn("OIDC access lookup failed", error.message);
    return false;
  }

  if (!allowed) {
    await setStatus(client, account, "revoked", true);
    await revokeOwnerKeys(client, account[2]);
  } else if (receivedLogout || status === "pending") {
    await setStatus(client, account, "active", receivedLogout);
  }
  return true;
}

export async function receiveOidcLogout(config: AppConfig, logout: { sub: string; jti: string; exp: number }) {
  const account: Account = [config.oidcIssuer, config.oidcClientId, logout.sub];
  return withTransaction(async (client) => {
    const access = await lockOidcUser(client, account);
    const receipt = await client.query(
      `INSERT INTO oidc_logout_receipts (issuer, client_id, jti, expires_at)
       VALUES ($1, $2, $3, to_timestamp($4)) ON CONFLICT DO NOTHING`,
      [config.oidcIssuer, config.oidcClientId, logout.jti, logout.exp + 10],
    );
    if (!receipt.rowCount && access.status !== "pending") return true;
    return reconcileOwner(client, config, account, access.status, Boolean(receipt.rowCount));
  });
}

export async function setOidcUserSuspended(ownerSub: string, suspended: boolean) {
  const { oidcIssuer, oidcClientId } = getAppConfig();
  const account: Account = [oidcIssuer, oidcClientId, ownerSub];
  return withTransaction(async (client) => {
    const { status } = await lockOidcUser(client, account);
    if (suspended) {
      if (status !== "suspended") await setStatus(client, account, "suspended", true);
      return revokeOwnerKeys(client, ownerSub);
    }
    if (status === "suspended") await setStatus(client, account, "revoked", false);
    return 0;
  });
}

async function reconcilePocketIdUsers(config: AppConfig) {
  const scope = [config.oidcIssuer, config.oidcClientId] as const;
  await withClient(async (leader) => {
    // All replicas share one sweep for this issuer and client.
    const lock = JSON.stringify(scope);
    const { rows: [{ acquired }] } = await leader.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired",
      [lock],
    );
    if (!acquired) return;
    try {
      const { rows: owners } = await leader.query<{ owner_sub: string }>(
        `SELECT candidate.owner_sub
         FROM (
           SELECT owner_sub FROM oidc_user_access WHERE issuer = $1 AND client_id = $2
           UNION SELECT owner_sub FROM oss_profiles
           UNION SELECT owner_sub FROM api_keys
                 WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())
         ) candidate
         LEFT JOIN oidc_user_access a
           ON a.issuer = $1 AND a.client_id = $2 AND a.owner_sub = candidate.owner_sub
         WHERE a.status IS NULL OR a.status IN ('active', 'pending')
         ORDER BY candidate.owner_sub`,
        [...scope],
      );
      for (const { owner_sub } of owners) {
        const account: Account = [...scope, owner_sub];
        await withTransaction(async (client) => {
          const { status } = await lockOidcUser(client, account);
          await reconcileOwner(client, config, account, status, false);
        });
      }
      await leader.query("DELETE FROM oidc_logout_receipts WHERE expires_at <= now()");
    } finally {
      await leader.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [lock]);
    }
  });
}

let scheduled = false;

export function startOidcAccessReconciliation() {
  const config = getAppConfig();
  if (!config.pocketIdApiKey || scheduled) return;
  scheduled = true;
  async function run() {
    try {
      await reconcilePocketIdUsers(config);
    } catch (error) {
      console.error("OIDC access reconciliation failed", error);
    } finally {
      setTimeout(() => void run(), config.oidcAccessRecheckSeconds * 1_000).unref();
    }
  }
  void run();
}
