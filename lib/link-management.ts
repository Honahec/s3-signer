import "server-only";

import type { PoolClient } from "pg";
import { HttpError } from "@/lib/api";
import type { ApiKeyScope } from "@/lib/api-keys";
import { mapLink, query, withTransaction } from "@/lib/db";
import { deleteObject } from "@/lib/s3";
import { publicLink } from "@/lib/serializers";
import type { ProfileSnapshot } from "@/lib/types";

export async function getLink(scope: ApiKeyScope, id: string) {
  const { rows: [row] } = await query(
    `SELECT l.*, p.disabled_at AS profile_disabled_at
     FROM download_links l JOIN oss_profiles p ON p.id = l.oss_profile_id
     WHERE l.id = $1 AND l.owner_sub = $2 AND l.deleted_at IS NULL
       AND ($3::uuid IS NULL OR l.oss_profile_id = $3)`,
    [id, scope.ownerSub, scope.profileId]
  );
  if (!row) throw new HttpError(404, "Download link not found");
  return publicLink(mapLink(row), row.profile_disabled_at);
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
  FROM download_links l JOIN oss_profiles p ON p.id = l.oss_profile_id AND p.owner_sub = l.owner_sub
  WHERE l.owner_sub = $1 AND l.deleted_at IS NULL`;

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

export async function deleteLink(scope: ApiKeyScope, id: string) {
  await withTransaction(async (client) => {
    const { rows: [row] } = await client.query<CleanupRow>(
      `${cleanupRows} AND l.id = $2 AND ($3::uuid IS NULL OR l.oss_profile_id = $3) FOR UPDATE OF l`,
      [scope.ownerSub, id, scope.profileId]
    );
    if (!row) throw new HttpError(404, "Download link not found");
    await removeLockedLink(client, row);
  });
}

export async function cleanupLinks(ownerSub: string) {
  return withTransaction(async (client) => {
    const { rows } = await client.query<CleanupRow>(
      `${cleanupRows} AND (l.valid_until <= now() OR l.downloads_served >= l.max_downloads)
       ORDER BY l.id FOR UPDATE OF l`,
      [ownerSub]
    );
    for (const row of rows) await removeLockedLink(client, row);
    return rows.length;
  });
}
