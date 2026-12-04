import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { z } from "zod";
import { HttpError, jsonError } from "@/lib/api";
import { query, withTransaction } from "@/lib/db";
import { getAppConfig } from "@/lib/env";
import { lockOidcUser } from "@/lib/oidc-user-access";
import type { PublicApiKey } from "@/lib/types";
import type { createApiKeySchema } from "@/lib/validators";

type ApiKeyRow = Omit<
  PublicApiKey,
  "profileDisabledAt" | "expiresAt" | "lastUsedAt" | "createdAt"
> & {
  profileDisabledAt: Date | null;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
};

const keyMetadata = `k.id, k.name, k.key_prefix AS "keyPrefix", k.profile_id AS "profileId",
  p.name AS "profileName", p.disabled_at AS "profileDisabledAt",
  k.expires_at AS "expiresAt", k.last_used_at AS "lastUsedAt",
  k.created_at AS "createdAt"`;

export async function listApiKeys(ownerSub: string) {
  const result = await query<ApiKeyRow>(
    `SELECT ${keyMetadata}
     FROM api_keys k LEFT JOIN oss_profiles p ON p.id = k.profile_id
     WHERE k.owner_sub = $1 AND k.revoked_at IS NULL
     ORDER BY k.created_at DESC`,
    [ownerSub]
  );
  return result.rows;
}

export async function createApiKey(
  ownerSub: string,
  sessionVersion: number,
  { name, profileId, expiresInSeconds }: z.infer<typeof createApiKeySchema>,
) {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
  if (!Number.isFinite(expiresAt.getTime())) {
    throw new HttpError(400, "API key expiration is out of range");
  }

  const token = `s3s_${randomBytes(32).toString("base64url")}`;
  const { oidcIssuer, oidcClientId } = getAppConfig();
  const key = await withTransaction(async (client) => {
    const access = await lockOidcUser(client, [oidcIssuer, oidcClientId, ownerSub]);
    if (access.status !== "active" || access.session_version !== sessionVersion) {
      throw new HttpError(401, "Unauthorized");
    }
    const { rows: [created] } = await client.query<ApiKeyRow>(
      `WITH created AS (
         INSERT INTO api_keys (id, owner_sub, name, key_prefix, key_hash, profile_id, expires_at)
         SELECT $1, $2, $3, $4, $5, id, $7
         FROM oss_profiles
         WHERE owner_sub = $2 AND disabled_at IS NULL
           AND (id = $6::uuid OR ($6::uuid IS NULL AND is_default))
         RETURNING *
       )
       SELECT ${keyMetadata}
       FROM created k JOIN oss_profiles p ON p.id = k.profile_id`,
      [randomUUID(), ownerSub, name, token.slice(0, 12), hashToken(token), profileId ?? null, expiresAt],
    );
    return created;
  });
  if (!key) {
    throw new HttpError(404, profileId ? "OSS profile not found" : "No default OSS profile");
  }
  return { key, token };
}

export async function revokeApiKey(ownerSub: string, id: string) {
  const result = await query(
    `UPDATE api_keys SET revoked_at = now()
     WHERE id = $1 AND owner_sub = $2 AND revoked_at IS NULL`,
    [id, ownerSub]
  );
  if (!result.rowCount) {
    throw new HttpError(404, "API key not found");
  }
}

export interface ApiKeyScope {
  ownerSub: string;
  profileId: string | null;
}

export async function requireApiKey(request: Request) {
  const token = /^Bearer +(s3s_[A-Za-z0-9_-]{43})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) {
    throw new HttpError(401, "Invalid or missing API key");
  }

  const { oidcIssuer, oidcClientId } = getAppConfig();
  const { rows: [key] } = await query<ApiKeyScope>(
    `UPDATE api_keys k SET last_used_at = clock_timestamp()
     WHERE key_hash = $1 AND revoked_at IS NULL
       AND (expires_at IS NULL OR expires_at > clock_timestamp())
       AND NOT EXISTS (
         SELECT 1 FROM oidc_user_access a
         WHERE a.issuer = $2 AND a.client_id = $3 AND a.owner_sub = k.owner_sub AND a.status <> 'active'
       )
     RETURNING owner_sub AS "ownerSub", profile_id AS "profileId"`,
    [hashToken(token), oidcIssuer, oidcClientId]
  );
  if (!key) {
    throw new HttpError(401, "Invalid or missing API key");
  }
  return key;
}

export function apiKeyError(error: unknown) {
  const response = jsonError(error);
  response.headers.set("Cache-Control", "no-store");
  if (response.status === 401) {
    response.headers.set("WWW-Authenticate", "Bearer");
  }
  return response;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
