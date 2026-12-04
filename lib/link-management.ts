import "server-only";

import type { PoolClient } from "pg";
import { HttpError } from "@/lib/api";
import type { ApiKeyScope } from "@/lib/api-keys";
import { mapLink, query, withTransaction } from "@/lib/db";
import { deleteObject, signDownloadUrl } from "@/lib/s3";
import { publicLink } from "@/lib/serializers";
import type { ProfileSnapshot } from "@/lib/types";

type RemoteLinkScope = { claimId: string };
type LinkScope = string | ApiKeyScope | RemoteLinkScope;

function historyScope(scope: string | RemoteLinkScope) {
  return typeof scope === "string"
    ? { where: "l.owner_sub = $1 AND l.profile_invite_claim_id IS NULL", value: scope }
    : { where: "l.profile_invite_claim_id = $1", value: scope.claimId };
}

function linkFilter(scope: LinkScope, id: string) {
  const link = "l.id = $1 AND l.deleted_at IS NULL";
  if (typeof scope !== "string" && "claimId" in scope) {
    return { where: `${link} AND l.profile_invite_claim_id = $2`, values: [id, scope.claimId] };
  }
  const ownedLink = `${link} AND l.owner_sub = $2 AND l.profile_invite_claim_id IS NULL`;
  if (typeof scope === "string") {
    return { where: ownedLink, values: [id, scope] };
  }
  return {
    where: `${ownedLink} AND l.profile_share_id IS NULL AND ($3::uuid IS NULL OR l.oss_profile_id = $3)`,
    values: [id, scope.ownerSub, scope.profileId],
  };
}

const linkProfiles = `FROM download_links l
  JOIN oss_profiles p ON p.id = l.oss_profile_id
  LEFT JOIN oss_profile_shares s ON s.id = l.profile_share_id
  LEFT JOIN profile_invite_claims c ON c.id = l.profile_invite_claim_id`;

const linkDetails = `SELECT l.*, p.disabled_at AS profile_disabled_at, COALESCE(s.revoked_at, c.revoked_at) AS share_revoked_at
  ${linkProfiles}`;

export async function listLinks(scope: string | RemoteLinkScope) {
  const { where, value } = historyScope(scope);
  const { rows } = await query(
    `${linkDetails} WHERE ${where} AND l.deleted_at IS NULL ORDER BY l.created_at DESC LIMIT 100`,
    [value],
  );
  return rows.map((row) => publicLink(mapLink(row), row.profile_disabled_at, row.share_revoked_at));
}

export async function getLink(scope: LinkScope, id: string) {
  const { where, values } = linkFilter(scope, id);
  const { rows: [row] } = await query(
    `${linkDetails} WHERE ${where}`,
    values,
  );
  if (!row) throw new HttpError(404, "Download link not found");
  return publicLink(mapLink(row), row.profile_disabled_at, row.share_revoked_at);
}

export async function redeemLink(id: string) {
  return withTransaction(async (client) => {
    const { rows: [row] } = await client.query(
      `SELECT l.object_key, l.valid_until, l.max_downloads, l.downloads_served,
         l.download_filename, l.profile_snapshot, p.access_key_id, p.encrypted_secret_access_key,
         p.encrypted_session_token, p.disabled_at, COALESCE(s.revoked_at, c.revoked_at) AS share_revoked_at
       ${linkProfiles}
       WHERE l.id = $1 AND l.deleted_at IS NULL FOR UPDATE OF l`,
      [id],
    );

    if (!row) throw new HttpError(404, "Download link not found");
    if (row.disabled_at) throw new HttpError(410, "OSS profile is disabled");
    if (row.share_revoked_at) throw new HttpError(410, "OSS profile share was revoked");
    if (row.valid_until !== null && new Date(row.valid_until).getTime() <= Date.now()) {
      throw new HttpError(410, "Download link has expired");
    }
    if (row.max_downloads !== null && row.downloads_served >= row.max_downloads) {
      throw new HttpError(429, "Download limit exceeded");
    }

    const url = await signDownloadUrl(
      {
        accessKeyId: row.access_key_id,
        encryptedSecretAccessKey: row.encrypted_secret_access_key,
        encryptedSessionToken: row.encrypted_session_token,
      },
      row.profile_snapshot as ProfileSnapshot,
      row.object_key,
      row.download_filename,
    );
    await client.query(
      "UPDATE download_links SET downloads_served = downloads_served + 1 WHERE id = $1",
      [id],
    );
    return url;
  });
}

interface CleanupRow {
  id: string;
  archive_object_key: string | null;
  archive_deleted_at: Date | null;
  profile_snapshot: ProfileSnapshot;
  access_key_id: string;
  encrypted_secret_access_key: string;
  encrypted_session_token: string | null;
}

const cleanupRows = `SELECT l.id, l.archive_object_key, l.archive_deleted_at, l.profile_snapshot,
  p.access_key_id, p.encrypted_secret_access_key, p.encrypted_session_token
  ${linkProfiles}`;

async function removeLockedLink(client: PoolClient, row: CleanupRow) {
  if (row.archive_object_key && !row.archive_deleted_at) {
    await deleteObject({
      ...row.profile_snapshot,
      accessKeyId: row.access_key_id,
      encryptedSecretAccessKey: row.encrypted_secret_access_key,
      encryptedSessionToken: row.encrypted_session_token,
    }, row.archive_object_key);
  }
  await client.query(
    `UPDATE download_links SET deleted_at = now(),
       archive_deleted_at = CASE WHEN archive_object_key IS NOT NULL
         THEN COALESCE(archive_deleted_at, now()) ELSE archive_deleted_at END
     WHERE id = $1`,
    [row.id]
  );
}

export async function deleteLink(scope: LinkScope, id: string) {
  const { where, values } = linkFilter(scope, id);
  await withTransaction(async (client) => {
    const { rows: [row] } = await client.query<CleanupRow>(
      `${cleanupRows} WHERE ${where} FOR UPDATE OF l`,
      values,
    );
    if (!row) throw new HttpError(404, "Download link not found");
    await removeLockedLink(client, row);
  });
}

export async function cleanupLinks(scope: string | RemoteLinkScope) {
  const { where, value } = historyScope(scope);
  return withTransaction(async (client) => {
    const { rows } = await client.query<CleanupRow>(
      `${cleanupRows} WHERE ${where} AND l.deleted_at IS NULL
       AND (l.valid_until <= now() OR l.downloads_served >= l.max_downloads OR COALESCE(s.revoked_at, c.revoked_at) IS NOT NULL)
       ORDER BY l.id FOR UPDATE OF l`,
      [value]
    );
    for (const row of rows) await removeLockedLink(client, row);
    return rows.length;
  });
}
