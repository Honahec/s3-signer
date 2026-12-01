import "server-only";

import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { buildArchiveEntryNames } from "@/lib/archive-entry-names";
import { createS3Client } from "@/lib/s3";
import type { ArchiveLayout } from "@/lib/archive-layout";
import type { OssProfile } from "@/lib/types";
import { Upload } from "@aws-sdk/lib-storage";
import { createStoredZipStream, sanitizeZipEntryName } from "@/lib/zip";

export async function createArchiveObject(
  profile: OssProfile,
  archiveKey: string,
  objectKeys: readonly string[],
  layout: ArchiveLayout
) {
  const client = createS3Client(profile);
  const entryNames = buildArchiveEntryNames(objectKeys, layout);
  const zip = createStoredZipStream(
    objectKeys.map((objectKey, index) => ({
      name: entryNames[index] ?? sanitizeZipEntryName(objectKey),
      body: async () => getObjectBody(client, profile.bucket, objectKey),
    }))
  );

  try {
    await new Upload({
      client,
      params: { Bucket: profile.bucket, Key: archiveKey, ContentType: "application/zip", Body: zip },
      partSize: 8 * 1024 * 1024,
      queueSize: 1,
    }).done();
  } finally {
    zip.destroy();
    client.destroy();
  }
}

async function getObjectBody(
  client: S3Client,
  bucket: string,
  key: string
): Promise<Readable> {
  const result = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
  if (!result.Body) {
    throw new Error(`Object body is empty: ${key}`);
  }

  if (isReadable(result.Body)) {
    return result.Body;
  }

  throw new Error(`Object body is not a Node stream: ${key}`);
}

function isReadable(value: unknown): value is Readable {
  return value instanceof Readable;
}
