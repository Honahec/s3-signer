import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { HttpError, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { mapLink, mapProfile, query } from "@/lib/db";
import { toJsonbParam } from "@/lib/db-json";
import { buildDownloadUrl } from "@/lib/env";
import { publicLink } from "@/lib/serializers";
import { createArchiveObject } from "@/lib/s3-archive";
import { deleteObject } from "@/lib/s3";
import type { OssProfile } from "@/lib/types";
import { createArchiveSchema } from "@/lib/validators";
import { isDebugMode } from "@/lib/runtime-mode";

export const runtime = "nodejs";

export async function POST(request: Request, context?: {
  params?: Promise<unknown>;
  // Only the authenticated v1 handler supplies this context.
  automation?: {
    profile: OssProfile;
    payload: z.infer<typeof createArchiveSchema>;
  };
}) {
  try {
    const { automation } = context ?? {};
    const ownerSub = automation?.profile.ownerSub ?? (await requireUser()).id;
    const payload = automation?.payload ?? createArchiveSchema.parse(await request.json());
    let profile = automation?.profile;
    if (!profile) {
      const profileResult = await query(
        "SELECT * FROM oss_profiles WHERE id = $1 AND owner_sub = $2 AND disabled_at IS NULL",
        [payload.profileId, ownerSub]
      );
      if (profileResult.rowCount === 0) {
        throw new HttpError(404, "OSS profile not found");
      }
      profile = mapProfile(profileResult.rows[0]);
    }
    const linkId = randomUUID();
    const archiveKey = `s3-signer-archives/${ownerSub}/${linkId}.zip`;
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
      const validUntil =
        payload.validForSeconds === null
          ? null
          : new Date(Date.now() + payload.validForSeconds * 1000);
      const result = await query(
        `INSERT INTO download_links (
          id, owner_sub, oss_profile_id, profile_snapshot, object_key,
          source_object_keys, archive_object_key, valid_until, max_downloads,
          download_filename
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING *`,
        [
          linkId,
          ownerSub,
          profile.id,
          toJsonbParam({
            name: profile.name,
            endpoint: profile.endpoint,
            region: profile.region,
            bucket: profile.bucket,
            forcePathStyle: profile.forcePathStyle,
          }),
          archiveKey,
          toJsonbParam(payload.objectKeys),
          archiveKey,
          validUntil,
          payload.maxDownloads ?? null,
          downloadFilename,
        ]
      );
      const link = mapLink(result.rows[0]);

      return NextResponse.json(
        { link: publicLink(link), url: buildDownloadUrl(link.id) },
        { status: 201 }
      );
    } catch (error) {
      try {
        await deleteObject(profile, archiveKey);
      } catch (cleanupError) {
        console.error(stageError("archive-cleanup", cleanupError));
      }
      throw stageError("archive-insert", error);
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonError(new HttpError(400, "Invalid JSON"));
    }
    return jsonError(error);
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
