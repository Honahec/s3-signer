import "server-only";

import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/api";
import { mapProfile, query, withClient } from "@/lib/db";
import { getAppConfig } from "@/lib/env";
import { requireActiveProfile } from "@/lib/link-profiles";
import { publicProfile, publicSharedProfile } from "@/lib/serializers";
import type { OssProfile, ProfileShareAccount, PublicOssProfile, SharedOssProfile } from "@/lib/types";

export type UsableProfile = OssProfile & {
  share?: { id: string; recipientSub: string; remote?: true };
};

type ProfileShareRow = { share_id: string | null; shared_by: string | null };

function accountScope(userSub: string) {
  const { oidcIssuer, oidcClientId } = getAppConfig();
  return [userSub, oidcIssuer, oidcClientId];
}

const usableProfiles = `SELECT p.*, s.id AS share_id, a.display_name AS shared_by
  FROM oss_profiles p
  LEFT JOIN oss_profile_shares s
    ON s.profile_id = p.id AND s.recipient_sub = $1 AND s.issuer = $2 AND s.client_id = $3
    AND s.revoked_at IS NULL
  LEFT JOIN oidc_user_access a
    ON a.issuer = s.issuer AND a.client_id = s.client_id AND a.owner_sub = p.owner_sub
    AND a.status = 'active'
  WHERE p.disabled_at IS NULL AND (p.owner_sub = $1 OR a.display_name IS NOT NULL)`;

export async function listDashboardProfiles(userSub: string) {
  const { rows } = await query<ProfileShareRow>(
    `${usableProfiles} ORDER BY p.is_default DESC, p.created_at DESC`,
    accountScope(userSub),
  );
  const profiles: PublicOssProfile[] = [];
  const sharedProfiles: SharedOssProfile[] = [];
  for (const row of rows) {
    const profile = mapProfile(row);
    if (profile.ownerSub === userSub) {
      profiles.push(publicProfile(profile));
    } else {
      sharedProfiles.push(publicSharedProfile(profile, row.shared_by ?? profile.ownerSub));
    }
  }
  return { profiles, sharedProfiles };
}

export async function requireUsableProfile(userSub: string, id: string): Promise<UsableProfile> {
  const { rows: [row] } = await query<ProfileShareRow>(
    `${usableProfiles} AND p.id = $4`,
    [...accountScope(userSub), id],
  );
  if (!row) throw new HttpError(404, "OSS profile not found");
  const profile = mapProfile(row);
  return row.share_id ? { ...profile, share: { id: row.share_id, recipientSub: userSub } } : profile;
}

export async function lockActiveProfileShare(client: PoolClient, shareId: string) {
  const result = await client.query(
    `SELECT s.id FROM oss_profile_shares s
     JOIN oss_profiles p ON p.id = s.profile_id
     JOIN oidc_user_access a
       ON a.issuer = s.issuer AND a.client_id = s.client_id AND a.owner_sub = p.owner_sub
     JOIN oidc_user_access r
       ON r.issuer = s.issuer AND r.client_id = s.client_id AND r.owner_sub = s.recipient_sub
     WHERE s.id = $1 AND s.revoked_at IS NULL AND p.disabled_at IS NULL
       AND a.status = 'active' AND r.status = 'active'
     FOR SHARE OF s, p, a, r`,
    [shareId],
  );
  if (!result.rowCount) throw new HttpError(404, "OSS profile not found");
}

export async function listProfileShareAccounts(ownerSub: string, profileId: string) {
  await requireActiveProfile(ownerSub, profileId);
  const { rows } = await query<ProfileShareAccount>(
    `SELECT a.owner_sub AS id, a.display_name AS name, s.id AS "shareId",
       a.status = 'active' AS "canShare"
     FROM oidc_user_access a
     LEFT JOIN oss_profile_shares s
       ON s.profile_id = $4 AND s.recipient_sub = a.owner_sub
       AND s.issuer = a.issuer AND s.client_id = a.client_id AND s.revoked_at IS NULL
     WHERE a.owner_sub <> $1 AND a.issuer = $2 AND a.client_id = $3 AND a.display_name IS NOT NULL
       AND (a.status = 'active' OR s.id IS NOT NULL)
     ORDER BY lower(a.display_name), a.owner_sub`,
    [...accountScope(ownerSub), profileId],
  );
  return rows;
}

export async function shareProfile(ownerSub: string, profileId: string, recipientSub: string) {
  const share = await withClient((client) => grantLocalProfile(client, ownerSub, profileId, recipientSub));
  return share.id;
}

export async function grantLocalProfile(client: PoolClient, ownerSub: string, profileId: string, recipientSub: string) {
  if (ownerSub === recipientSub) throw new HttpError(400, "Choose another S3 Signer user");
  const newId = randomUUID();
  const { rows: [share] } = await client.query<{ id: string }>(
    `INSERT INTO oss_profile_shares (id, profile_id, issuer, client_id, recipient_sub)
     SELECT $6, p.id, r.issuer, r.client_id, r.owner_sub
     FROM oss_profiles p
     JOIN oidc_user_access r ON r.issuer = $2 AND r.client_id = $3 AND r.owner_sub = $5
     WHERE p.owner_sub = $1 AND p.id = $4 AND p.disabled_at IS NULL
       AND r.status = 'active' AND r.display_name IS NOT NULL
     FOR SHARE OF p, r
     ON CONFLICT (profile_id, issuer, client_id, recipient_sub) WHERE revoked_at IS NULL
     DO UPDATE SET recipient_sub = EXCLUDED.recipient_sub
     RETURNING id`,
    [...accountScope(ownerSub), profileId, recipientSub, newId],
  );
  if (!share) throw new HttpError(404, "OSS profile or recipient is unavailable");
  return { id: share.id, created: share.id === newId };
}

export async function revokeProfileShare(ownerSub: string, profileId: string, shareId: string) {
  const result = await query(
    `UPDATE oss_profile_shares s SET revoked_at = COALESCE(s.revoked_at, now())
     FROM oss_profiles p
     WHERE s.profile_id = p.id AND p.owner_sub = $1 AND s.issuer = $2 AND s.client_id = $3
       AND p.id = $4 AND s.id = $5`,
    [...accountScope(ownerSub), profileId, shareId],
  );
  if (!result.rowCount) throw new HttpError(404, "Profile share not found");
}
