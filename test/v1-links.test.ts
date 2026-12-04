import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as DbModule from "@/lib/db";

vi.mock("server-only", () => ({}));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof DbModule>();
  return { ...actual, query: vi.fn(), withTransaction: vi.fn() };
});
vi.mock("@/lib/s3-archive", () => ({ createArchiveObject: vi.fn() }));
vi.mock("@/lib/s3", () => ({ deleteObject: vi.fn(), signDownloadUrl: vi.fn() }));
vi.mock("@/lib/env", () => ({
  buildDownloadUrl: (id: string) => `https://download.test/${id}`,
  getAppConfig: () => ({ oidcAdminGroups: ["admins"] }),
}));

import { getServerSession } from "next-auth";
import { POST as cleanupLinks } from "@/app/api/links/cleanup/route";
import { POST as webCreateArchive } from "@/app/api/archives/route";
import { POST as webCreateLink } from "@/app/api/links/route";
import { GET as webGetLink } from "@/app/api/links/[id]/route";
import { POST as webDeleteLink } from "@/app/api/links/[id]/delete/route";
import { GET as downloadLink } from "@/app/download/[id]/route";
import { query, withTransaction } from "@/lib/db";
import { createArchiveObject } from "@/lib/s3-archive";
import { deleteObject, signDownloadUrl } from "@/lib/s3";
import { POST as createLink } from "@/app/api/v1/links/route";
import { GET as getLink } from "@/app/api/v1/links/[id]/route";
import { POST as deleteLink } from "@/app/api/v1/links/[id]/delete/route";
import { POST as createArchive } from "@/app/api/v1/archives/route";

const mockedQuery = vi.mocked(query);
const mockedTransaction = vi.mocked(withTransaction);
const token = `s3s_${"a".repeat(43)}`;
const owner = "owner-a";
const profileId = "20000000-0000-4000-8000-000000000002";
const otherProfileId = "30000000-0000-4000-8000-000000000003";
const linkId = "10000000-0000-4000-8000-000000000001";
const profile = {
  id: profileId,
  owner_sub: owner,
  name: "primary",
  endpoint: "https://s3.test",
  region: "test-1",
  bucket: "bucket",
  access_key_id: "access",
  encrypted_secret_access_key: "secret",
  encrypted_session_token: null,
  force_path_style: false,
  is_default: true,
  disabled_at: null,
  created_at: new Date("2026-01-01"),
  updated_at: new Date("2026-01-01"),
};
const link = {
  id: linkId,
  owner_sub: owner,
  oss_profile_id: profileId,
  profile_snapshot: { name: "primary", endpoint: "https://s3.test", region: "test-1", bucket: "bucket", forcePathStyle: false },
  object_key: "path/file.txt",
  source_object_keys: null,
  archive_object_key: null,
  archive_deleted_at: null,
  valid_until: null,
  max_downloads: null,
  downloads_served: 0,
  download_filename: null,
  created_at: new Date("2026-01-01"),
  deleted_at: null,
};

function result(rows: Record<string, unknown>[], rowCount = rows.length) {
  return { rows, rowCount, command: "SELECT", oid: 0, fields: [] };
}

function request(path: string, body?: unknown, bearer = token) {
  return new Request(`http://test${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${bearer}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("LOCAL_DEV_AUTH_BYPASS", "false");
});

afterEach(() => vi.unstubAllEnvs());

describe("Web routes", () => {
  it("does not accept a Bearer token or client-supplied automation context in place of a session", async () => {
    const context = { params: Promise.resolve({ id: linkId }) };
    const body = { profileId, objectKey: "file", objectKeys: ["file"], automation: { profile }, apiKey: { ownerSub: owner } };
    const responses = await Promise.all([
      webCreateLink(request("/api/links", body)),
      webCreateArchive(request("/api/archives", body)),
      webGetLink(request("/api/links/" + linkId), context),
      webDeleteLink(request("/api/links/" + linkId), context),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401]);
    expect(mockedQuery).not.toHaveBeenCalled();
    expect(mockedTransaction).not.toHaveBeenCalled();
  });

  it("still creates an archive using the Web session and profileId", async () => {
    vi.mocked(getServerSession).mockResolvedValueOnce({ user: { id: owner, groups: ["admins"] }, expires: "2099-01-01" });
    mockedQuery
      .mockResolvedValueOnce(result([profile]))
      .mockResolvedValueOnce(result([{ ...link, archive_object_key: "archives/test.zip", source_object_keys: ["folder/a.txt"] }]));

    const response = await webCreateArchive(request("/api/archives", {
      profileId, objectKeys: ["folder/a.txt"], archiveLayout: "preserve", validForSeconds: null,
    }));

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      link: { profileId, isArchive: true, sourceObjectKeys: ["folder/a.txt"], validUntil: null },
      url: `https://download.test/${linkId}`,
    });
    expect(createArchiveObject).toHaveBeenCalledWith(expect.objectContaining({ id: profileId }), expect.stringMatching(/\.zip$/), ["folder/a.txt"], "preserve");
  });

  it("saves a shared link under the recipient and its original grant", async () => {
    const recipient = "recipient-b";
    const shareId = "40000000-0000-4000-8000-000000000004";
    vi.mocked(getServerSession).mockResolvedValueOnce({ user: { id: recipient, groups: ["admins"] }, expires: "2099-01-01" });
    mockedQuery.mockResolvedValueOnce(result([{ ...profile, share_id: shareId }]));
    const client = { query: vi.fn()
      .mockResolvedValueOnce(result([{ id: shareId }]))
      .mockResolvedValueOnce(result([{ ...link, owner_sub: recipient, profile_share_id: shareId }])) };
    mockedTransaction.mockImplementation((callback) => callback(client as never));

    const response = await webCreateLink(request("/api/links", { profileId, objectKey: "file", validForSeconds: null }));

    expect(response.status).toBe(201);
    expect(client.query.mock.calls[0]?.[1]).toEqual([shareId]);
    expect(client.query.mock.calls[1]?.[1]).toEqual(expect.arrayContaining([recipient, profileId, shareId]));
    expect(client.query.mock.calls[1]?.[1]).not.toContain(owner);
  });

  it("cleans up an uploaded archive if its share was revoked during creation", async () => {
    vi.mocked(getServerSession).mockResolvedValueOnce({ user: { id: "recipient-b", groups: ["admins"] }, expires: "2099-01-01" });
    mockedQuery.mockResolvedValueOnce(result([{ ...profile, share_id: "40000000-0000-4000-8000-000000000004" }]));
    const client = { query: vi.fn().mockResolvedValueOnce(result([])) };
    mockedTransaction.mockImplementation((callback) => callback(client as never));

    const response = await webCreateArchive(request("/api/archives", { profileId, objectKeys: ["folder/a.txt"], validForSeconds: null }));

    expect(response.status).toBe(404);
    expect(createArchiveObject).toHaveBeenCalledOnce();
    expect(client.query).toHaveBeenCalledOnce();
    expect(deleteObject).toHaveBeenCalledWith(expect.objectContaining({ id: profileId }), expect.stringMatching(/^s3-signer-archives\/recipient-b\/.+\.zip$/));
  });
});

describe("Public downloads", () => {
  it("stops a revoked shared link before signing or consuming a download", async () => {
    const client = { query: vi.fn().mockResolvedValueOnce(result([{ ...link, share_revoked_at: new Date() }])) };
    mockedTransaction.mockImplementation((callback) => callback(client as never));

    const response = await downloadLink(request("/download/" + linkId), { params: Promise.resolve({ id: linkId }) });

    expect(response.status).toBe(410);
    expect(signDownloadUrl).not.toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledOnce();
  });
});

describe("V1 bearer routes", () => {
  it.each([
    ["missing", new Request("http://test/api/v1/links")],
    ["malformed", request("/api/v1/links", undefined, "wrong")],
  ])("rejects %s bearer credentials before profile or link access", async (_label, req) => {
    const response = await getLink(req, { params: Promise.resolve({ id: linkId }) });

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(mockedQuery).not.toHaveBeenCalled();
  });

  it("rejects an API key with no active credential in storage", async () => {
    mockedQuery.mockResolvedValueOnce(result([]));

    const response = await getLink(request("/api/v1/links"), { params: Promise.resolve({ id: linkId }) });

    expect(response.status).toBe(401);
    expect(mockedQuery).toHaveBeenCalledTimes(1);
  });

  it("uses a bound profile by default and stores permanent links when validForSeconds is null", async () => {
    mockedQuery
      .mockResolvedValueOnce(result([{ ownerSub: owner, profileId }]))
      .mockResolvedValueOnce(result([profile]));
    mockedQuery.mockResolvedValueOnce(result([link]));

    const response = await createLink(request("/api/v1/links", { objectKey: "path/file.txt", validForSeconds: null }));

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ link: { profileId, validUntil: null } });
    expect(mockedQuery.mock.calls[1]?.[1]).toEqual([owner, profileId]);
    expect(mockedQuery.mock.calls[2]?.[1]?.at(5)).toBeNull();
  });

  it("rejects a UUID that differs from the key's bound profile", async () => {
    mockedQuery.mockResolvedValueOnce(result([{ ownerSub: owner, profileId }]));

    const response = await createLink(request("/api/v1/links", { objectKey: "file", profile: otherProfileId }));

    expect(response.status).toBe(403);
    expect(mockedQuery).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["UUID", profileId, [owner, profileId]],
    ["name", "primary", [owner, "primary"]],
    ["default", undefined, [owner]],
  ])("resolves an unbound key by %s", async (_label, selector, expectedParams) => {
    mockedQuery
      .mockResolvedValueOnce(result([{ ownerSub: owner, profileId: null }]))
      .mockResolvedValueOnce(result([profile]));
    mockedQuery.mockResolvedValueOnce(result([link]));
    const body = { objectKey: "path/file.txt", ...(selector === undefined ? {} : { profile: selector }) };
    const earliest = Date.now() + 86400 * 1000;

    const response = await createLink(request("/api/v1/links", body));

    expect(response.status).toBe(201);
    expect(mockedQuery.mock.calls[1]?.[1]).toEqual(expectedParams);
    const expires = mockedQuery.mock.calls[2]?.[1]?.at(5) as Date;
    expect(expires.getTime()).toBeGreaterThanOrEqual(earliest);
    expect(expires.getTime()).toBeLessThanOrEqual(Date.now() + 86400 * 1000);
  });

  it("returns 409 for an ambiguous profile name", async () => {
    mockedQuery
      .mockResolvedValueOnce(result([{ ownerSub: owner, profileId: null }]))
      .mockResolvedValueOnce(result([profile, { ...profile, id: otherProfileId }]));

    const response = await createLink(request("/api/v1/links", { objectKey: "file", profile: "primary" }));

    expect((await response.json()).message).toMatch(/UUID/);
    expect(response.status).toBe(409);
  });

  it("scopes status reads by both owner and key binding", async () => {
    mockedQuery
      .mockResolvedValueOnce(result([{ ownerSub: owner, profileId }]))
      .mockResolvedValueOnce(result([]));

    const response = await getLink(request("/api/v1/links"), { params: Promise.resolve({ id: linkId }) });

    expect(response.status).toBe(404);
    expect(mockedQuery.mock.calls[1]?.[1]).toEqual([linkId, owner, profileId]);
  });

  it.each([
    ["web", webDeleteLink],
    ["v1", deleteLink],
    ["batch", cleanupLinks],
  ] as const)("cleans up the original storage location via %s", async (_entry, remove) => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: owner, groups: ["admins"] } });
    mockedQuery.mockResolvedValueOnce(result([{ ownerSub: owner, profileId }]));
    const row = {
      id: linkId,
      archive_object_key: "archive.zip",
      archive_deleted_at: null,
      profile_snapshot: link.profile_snapshot,
      access_key_id: "rotated-key",
      encrypted_secret_access_key: "current-secret",
      encrypted_session_token: null,
    };
    const client = { query: vi.fn().mockResolvedValueOnce(result([row])).mockResolvedValueOnce(result([])) };
    mockedTransaction.mockImplementation((callback) => callback(client as never));

    const response = await remove(request("/links/" + linkId, {}), { params: Promise.resolve({ id: linkId }) });

    expect(response.status).toBe(200);
    expect(deleteObject).toHaveBeenCalledWith({
      ...link.profile_snapshot,
      accessKeyId: row.access_key_id,
      encryptedSecretAccessKey: row.encrypted_secret_access_key,
      encryptedSessionToken: null,
    }, row.archive_object_key);
    expect(client.query.mock.calls[1]?.[1]).toEqual([linkId]);
  });

  it("does not soft-delete when archive object cleanup fails", async () => {
    mockedQuery.mockResolvedValueOnce(result([{ ownerSub: owner, profileId }]));
    const client = { query: vi.fn()
      .mockResolvedValueOnce(result([{ archive_object_key: "archives/a.zip", archive_deleted_at: null, oss_profile_id: profileId, profile_snapshot: link.profile_snapshot }])) };
    mockedTransaction.mockImplementation(async (callback) => callback(client as never));
    vi.mocked(deleteObject).mockRejectedValueOnce(new Error("S3 unavailable"));

    const response = await deleteLink(request("/api/v1/links"), { params: Promise.resolve({ id: linkId }) });

    expect(response.status).toBe(500);
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("passes archive layout through and attempts ZIP cleanup when persistence fails", async () => {
    mockedQuery
      .mockResolvedValueOnce(result([{ ownerSub: owner, profileId }]))
      .mockResolvedValueOnce(result([profile]))
      .mockRejectedValueOnce(new Error("database unavailable"));
    vi.mocked(createArchiveObject).mockResolvedValueOnce(undefined);
    vi.mocked(deleteObject).mockResolvedValueOnce(undefined);

    const response = await createArchive(request("/api/v1/archives", {
      objectKeys: ["folder/a.txt"],
      archiveLayout: "flat",
      validForSeconds: null,
    }));

    expect(response.status).toBe(500);
    expect(createArchiveObject).toHaveBeenCalledWith(expect.objectContaining({ id: profileId }), expect.stringMatching(/\.zip$/), ["folder/a.txt"], "flat");
    expect(deleteObject).toHaveBeenCalledOnce();
  });
});
