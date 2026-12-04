import "server-only";

import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { HttpError } from "@/lib/api";
import { mapLink, query, withTransaction } from "@/lib/db";
import { toJsonbParam } from "@/lib/db-json";
import { buildDownloadUrl } from "@/lib/env";
import { lockRemoteProfileGrant } from "@/lib/profile-invitations";
import { lockActiveProfileShare, type UsableProfile } from "@/lib/profile-shares";
import { isDebugMode } from "@/lib/runtime-mode";
import { deleteObject } from "@/lib/s3";
import { createArchiveObject } from "@/lib/s3-archive";
import { publicLink } from "@/lib/serializers";
import type { OssProfile } from "@/lib/types";
import type { createArchiveSchema, createLinkSchema } from "@/lib/validators";

function profileSnapshot({ name, endpoint, region, bucket, forcePathStyle }: OssProfile) {
  return { name, endpoint, region, bucket, forcePathStyle };
}

function validUntil(seconds: number | null) {
  return seconds === null ? null : new Date(Date.now() + seconds * 1000);
}

async function insertLink(share: UsableProfile["share"], sql: string, values: unknown[]) {
  if (!share) return query(sql, values);
  return withTransaction(async (client) => {
    // ZIP generation may take place before the owner revokes the share.
    if (share.remote) await lockRemoteProfileGrant(client, share.id);
    else await lockActiveProfileShare(client, share.id);
    return client.query(sql, values);
  });
}

export async function createDownloadLink(
  profile: UsableProfile,
  payload: Omit<z.infer<typeof createLinkSchema>, "profileId">
) {
  const result = await insertLink(profile.share,
    `INSERT INTO download_links (
      id, owner_sub, oss_profile_id, profile_snapshot, object_key,
      valid_until, max_downloads, download_filename, profile_share_id, profile_invite_claim_id
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING *`,
    [
      randomUUID(),
      profile.share?.recipientSub ?? profile.ownerSub,
      profile.id,
      profileSnapshot(profile),
      payload.objectKey,
      validUntil(payload.validForSeconds),
      payload.maxDownloads ?? null,
      payload.downloadFilename || null,
      profile.share?.remote ? null : profile.share?.id ?? null,
      profile.share?.remote ? profile.share.id : null,
    ]
  );

  const link = mapLink(result.rows[0]);
  return { link: publicLink(link), url: buildDownloadUrl(link.id) };
}

export async function createArchiveLink(
  profile: UsableProfile,
  payload: Omit<z.infer<typeof createArchiveSchema>, "profileId">
) {
  const linkId = randomUUID();
  const ownerSub = profile.share?.recipientSub ?? profile.ownerSub;
  const archivePrefix = profile.share?.remote ? `remote/${profile.share.id}` : ownerSub;
  const archiveKey = `s3-signer-archives/${archivePrefix}/${linkId}.zip`;
  const downloadFilename = payload.downloadFilename ?? `${linkId}.zip`;

  try {
    await createArchiveObject(
      profile,
      archiveKey,
      payload.objectKeys,
      payload.archiveLayout
    );
  } catch (error) {
    throw stageError("archive-create", error);
  }

  try {
    const result = await insertLink(profile.share,
      `INSERT INTO download_links (
        id, owner_sub, oss_profile_id, profile_snapshot, object_key,
        source_object_keys, archive_object_key, valid_until, max_downloads,
        download_filename, profile_share_id, profile_invite_claim_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *`,
      [
        linkId,
        ownerSub,
        profile.id,
        toJsonbParam(profileSnapshot(profile)),
        archiveKey,
        toJsonbParam(payload.objectKeys),
        archiveKey,
        validUntil(payload.validForSeconds),
        payload.maxDownloads ?? null,
        downloadFilename,
        profile.share?.remote ? null : profile.share?.id ?? null,
        profile.share?.remote ? profile.share.id : null,
      ]
    );
    const link = mapLink(result.rows[0]);

    return { link: publicLink(link), url: buildDownloadUrl(link.id) };
  } catch (error) {
    try {
      await deleteObject(profile, archiveKey);
    } catch (cleanupError) {
      console.error(stageError("archive-cleanup", cleanupError));
    }
    if (error instanceof HttpError) throw error;
    throw stageError("archive-insert", error);
  }
}

function stageError(stage: string, error: unknown) {
  const wrapped = error instanceof Error ? error : new Error(String(error));
  wrapped.message = `[archives:${stage}] ${wrapped.message}`;

  if (isDebugMode()) {
    console.error(wrapped);
  }

  return wrapped;
}
