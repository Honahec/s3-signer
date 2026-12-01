import { describe, expect, it } from "vitest";
import { ARCHIVE_LAYOUTS } from "@/lib/archive-layout";
import {
  createApiKeySchema,
  createV1ArchiveSchema,
  createV1LinkSchema,
  createArchiveSchema,
  createLinkSchema,
  createProfileSchema,
  listObjectsSchema,
} from "@/lib/validators";

describe("validators", () => {
  it.each([
    [createApiKeySchema, { name: "ci", profile: "release" }],
    [createV1LinkSchema, { objectKey: "file", profileId: "release" }],
    [createV1ArchiveSchema, { objectKeys: ["file"], profileId: "release" }],
  ] as const)("rejects a misplaced profile selector", (schema, payload) => {
    expect(schema.safeParse(payload).success).toBe(false);
  });

  it("accepts S3-compatible OSS profile input", () => {
    const result = createProfileSchema.parse({
      name: "Aliyun Hangzhou",
      endpoint: "https://s3.oss-cn-hangzhou.aliyuncs.com",
      region: "oss-cn-hangzhou",
      bucket: "private-bucket",
      accessKeyId: "access-key",
      secretAccessKey: "secret",
      forcePathStyle: false,
      isDefault: true,
    });

    expect(result.forcePathStyle).toBe(false);
    expect(result.isDefault).toBe(true);
  });

  it("rejects non-HTTPS OSS endpoints", () => {
    expect(() =>
      createProfileSchema.parse({
        name: "Local",
        endpoint: "http://127.0.0.1:9000",
        region: "local",
        bucket: "bucket",
        accessKeyId: "access-key",
        secretAccessKey: "secret",
      })
    ).toThrow("endpoint must be an HTTPS URL");
  });

  it("bounds link validity to the stored database window", () => {
    expect(() =>
      createLinkSchema.parse({
        profileId: "00000000-0000-4000-8000-000000000000",
        objectKey: "file.zip",
        validForSeconds: 59,
      })
    ).toThrow();
  });

  it("accepts permanent link validity", () => {
    expect(
      createLinkSchema.parse({
        profileId: "00000000-0000-4000-8000-000000000000",
        objectKey: "file.zip",
        validForSeconds: null,
      }).validForSeconds
    ).toBeNull();
  });

  it("accepts object keyword search input", () => {
    expect(
      listObjectsSchema.parse({
        profileId: "00000000-0000-4000-8000-000000000000",
        query: "invoice",
      }).query
    ).toBe("invoice");
  });

  it("accepts archive creation input", () => {
    const result = createArchiveSchema.parse({
      profileId: "00000000-0000-4000-8000-000000000000",
      objectKeys: ["archives/a.txt", "archives/b.txt"],
      archiveLayout: ARCHIVE_LAYOUTS.flat,
      validForSeconds: 3600,
      downloadFilename: "bundle.zip",
    });

    expect(result.objectKeys).toHaveLength(2);
    expect(result.downloadFilename).toBe("bundle.zip");
    expect(result.archiveLayout).toBe(ARCHIVE_LAYOUTS.flat);
  });

  it("accepts permanent archive link validity", () => {
    expect(
      createArchiveSchema.parse({
        profileId: "00000000-0000-4000-8000-000000000000",
        objectKeys: ["archives/a.txt", "archives/b.txt"],
        validForSeconds: null,
        downloadFilename: "bundle.zip",
      }).validForSeconds
    ).toBeNull();
  });

  it("defaults archive layout to preserve", () => {
    expect(
      createArchiveSchema.parse({
        profileId: "00000000-0000-4000-8000-000000000000",
        objectKeys: ["archives/a.txt"],
        validForSeconds: 3600,
        downloadFilename: "bundle.zip",
      }).archiveLayout
    ).toBe(ARCHIVE_LAYOUTS.preserve);
  });
});
