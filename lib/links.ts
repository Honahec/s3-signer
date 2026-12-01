import "server-only";

import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { HttpError } from "@/lib/api";
import { mapLink, mapProfile, query, withTransaction } from "@/lib/db";
import { toJsonbParam } from "@/lib/db-json";
import { isDebugMode } from "@/lib/runtime-mode";
import { deleteObject } from "@/lib/s3";
import { createArchiveObject } from "@/lib/s3-archive";
import { publicLink } from "@/lib/serializers";
import type { OssProfile, ProfileSnapshot } from "@/lib/types";
import type { createArchiveSchema, createLinkSchema } from "@/lib/validators";

type SingleLinkInput = Omit<z.infer<typeof createLinkSchema>, "profileId">;
type ArchiveLinkInput = Omit<z.infer<typeof createArchiveSchema>, "profileId">;
type LinkOptions = Omit<SingleLinkInput, "objectKey">;
type LinkScope = { ownerSub: string; profileId?: string | null };

export async function createLink(profile: OssProfile, payload: SingleLinkInput) {
  return insertLink(profile, randomUUID(), payload.objectKey, payload);
}

export async function createArchiveLink(profile: OssProfile, payload: ArchiveLinkInput) {
  const linkId = randomUUID();
  const archiveKey = `s3-signer-archives/${profile.ownerSub}/${linkId}.zip`;
  try {
    await createArchiveObject(profile, archiveKey, payload.objectKeys, payload.archiveLayout);
  } catch (error) {
    throw stageError("archive-create", error);
  }

  try {
    return await insertLink(
      profile,
      linkId,
      archiveKey,
      { ...payload, downloadFilename: payload.downloadFilename ?? `${linkId}.zip` },
      payload.objectKeys
    );
  } catch (error) {
    try {
      await deleteObject(profile, archiveKey);
    } catch (cleanupError) {
      console.error(stageError("archive-cleanup", cleanupError));
    }
    throw stageError("archive-insert", error);
  }
}

async function insertLink(
  profile: OssProfile,
  id: string,
  objectKey: string,
  options: LinkOptions,
  sourceObjectKeys?: string[]
) {
  const validUntil = options.validForSeconds === null
    ? null
    : new Date(Date.now() + options.validForSeconds * 1000);
  const { rows: [row] } = await query(
    `INSERT INTO download_links (
       id, owner_sub, oss_profile_id, profile_snapshot, object_key,
       source_object_keys, archive_object_key, valid_until, max_downloads, download_filename
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      id,
      profile.ownerSub,
      profile.id,
      toJsonbParam({
        name: profile.name,
        endpoint: profile.endpoint,
        region: profile.region,
        bucket: profile.bucket,
        forcePathStyle: profile.forcePathStyle,
      }),
      objectKey,
      sourceObjectKeys ? toJsonbParam(sourceObjectKeys) : null,
      sourceObjectKeys ? objectKey : null,
      validUntil,
      options.maxDownloads ?? null,
      options.downloadFilename || null,
    ]
  );
  const link = publicLink(mapLink(row));
  return { link, url: link.downloadUrl };
}

export async function getLink({ ownerSub, profileId }: LinkScope, id: string) {
  const { rows: [row] } = await query(
    `SELECT l.*, p.disabled_at AS profile_disabled_at
     FROM download_links l
     JOIN oss_profiles p ON p.id = l.oss_profile_id
     WHERE l.id = $1 AND l.owner_sub = $2 AND l.deleted_at IS NULL
       AND ($3::uuid IS NULL OR l.oss_profile_id = $3)`,
    [id, ownerSub, profileId ?? null]
  );
  if (!row) {
    throw new HttpError(404, "Download link not found");
  }
  return publicLink(mapLink(row), row.profile_disabled_at);
}

export async function deleteLink({ ownerSub, profileId }: LinkScope, id: string) {
  await withTransaction(async (client) => {
    const { rows: [row] } = await client.query(
      `SELECT archive_object_key, archive_deleted_at, oss_profile_id, profile_snapshot
       FROM download_links
       WHERE id = $1 AND owner_sub = $2 AND deleted_at IS NULL
         AND ($3::uuid IS NULL OR oss_profile_id = $3)
       FOR UPDATE`,
      [id, ownerSub, profileId ?? null]
    );
    if (!row) {
      throw new HttpError(404, "Download link not found");
    }

    if (row.archive_object_key && !row.archive_deleted_at) {
      const { rows: [profile] } = await client.query(
        "SELECT * FROM oss_profiles WHERE id = $1 AND owner_sub = $2",
        [row.oss_profile_id, ownerSub]
      );
      if (!profile) {
        throw new HttpError(404, "OSS profile not found");
      }
      // The profile's current credentials may have rotated; the ZIP's location has not.
      const snapshot = row.profile_snapshot as ProfileSnapshot;
      await deleteObject({ ...mapProfile(profile), ...snapshot }, row.archive_object_key);
      await client.query("UPDATE download_links SET archive_deleted_at = now() WHERE id = $1", [id]);
    }

    await client.query("UPDATE download_links SET deleted_at = now() WHERE id = $1", [id]);
  });
}

function stageError(stage: string, error: unknown) {
  const wrapped = error instanceof Error ? error : new Error(String(error));
  wrapped.message = `[archives:${stage}] ${wrapped.message}`;

  if (isDebugMode()) {
    console.error(wrapped);
  }
  return wrapped;
}
