import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as DbModule from "@/lib/db";

vi.mock("server-only", () => ({}));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("@/lib/env", () => ({
  getAppConfig: () => ({
    authSecret: "secret",
    oidcIssuer: "https://issuer.test",
    oidcClientId: "client",
    oidcClientSecret: "client-secret",
    oidcAdminGroups: ["admins"],
  }),
}));
vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof DbModule>();
  return { ...actual, query: vi.fn(), withTransaction: vi.fn() };
});
vi.mock("@/lib/oidc-user-access", () => ({ lockOidcUser: vi.fn() }));
import { getServerSession } from "next-auth";
import { query, withTransaction } from "@/lib/db";
import { lockOidcUser } from "@/lib/oidc-user-access";
import { apiKeyProfileLabel, apiKeyStatus } from "@/app/dashboard-utils";
import { GET, POST } from "@/app/api/api-keys/route";
import { POST as revoke } from "@/app/api/api-keys/[id]/revoke/route";

const mockedSession = vi.mocked(getServerSession);
const mockedQuery = vi.mocked(query);
const owner = "user-a";
const keyId = "10000000-0000-4000-8000-000000000001";
const profileId = "20000000-0000-4000-8000-000000000002";
const keyRow = {
  id: keyId,
  name: "automation",
  keyPrefix: "s3s_preview1",
  profileId: null,
  profileName: null,
  profileDisabledAt: null,
  expiresAt: null,
  lastUsedAt: null,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
};

function session(id = owner) {
  mockedSession.mockResolvedValue({ user: { id, groups: ["admins"] }, expires: "2099-01-01" });
}

beforeEach(() => {
  vi.resetAllMocks();
  session();
  vi.mocked(withTransaction).mockImplementation((callback) =>
    callback({ query: mockedQuery } as unknown as import("pg").PoolClient));
  vi.mocked(lockOidcUser).mockResolvedValue({ status: "active", session_version: 0 });
});

afterEach(() => vi.unstubAllEnvs());

describe("API key management routes", () => {
  it("requires a real OIDC session even when the local bypass flag is enabled", async () => {
    vi.stubEnv("LOCAL_DEV_AUTH_BYPASS", "true");
    vi.stubEnv("AUTH_URL", "http://127.0.0.1");
    mockedSession.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mockedQuery).not.toHaveBeenCalled();
  });

  it("stores a digest, binding and expiration while returning the issued token", async () => {
    mockedQuery.mockImplementationOnce(async (_sql, values) => ({
      rows: [{ ...keyRow, keyPrefix: values?.[3] }],
      rowCount: 1, command: "INSERT", oid: 0, fields: [],
    }));

    const before = Date.now();
    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      body: JSON.stringify({ name: "automation", profileId, expiresInSeconds: 60 }),
    }));
    const { key, token } = await response.json();

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(token).toMatch(/^s3s_[A-Za-z0-9_-]{43}$/);
    expect(key.keyPrefix).toBe(token.slice(0, 12));
    const params = mockedQuery.mock.calls[0]?.[1];
    expect(params).toContain(createHash("sha256").update(token).digest("hex"));
    expect(params).not.toContain(token);
    expect(params?.at(-2)).toBe(profileId);
    expect((params?.at(-1) as Date).getTime()).toBeGreaterThanOrEqual(before + 60_000);
  });

  it("does not accept null expiry", async () => {
    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "bad", expiresInSeconds: null }),
    }));

    expect(response.status).toBe(400);
    expect(mockedQuery).not.toHaveBeenCalled();
  });

  it("defaults to 30 days and the owner's default profile", async () => {
    mockedQuery.mockResolvedValueOnce({
      rows: [{ ...keyRow, profileId }], rowCount: 1, command: "INSERT", oid: 0, fields: [],
    });
    const start = Date.now();
    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "automation" }),
    }));
    const [sql, values] = mockedQuery.mock.calls[0]!;
    expect(response.status).toBe(201);
    expect(sql).toContain("owner_sub = $2 AND disabled_at IS NULL");
    expect(sql).toContain("$6::uuid IS NULL AND is_default");
    expect(values?.[5]).toBeNull();
    expect((values?.[6] as Date).getTime()).toBeGreaterThanOrEqual(start + 30 * 86_400_000);
  });

  it("refuses key issuance when the session was revoked after the HTTP check", async () => {
    vi.mocked(lockOidcUser).mockResolvedValueOnce({ status: "active", session_version: 1 });
    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "automation" }),
    }));
    expect(response.status).toBe(401);
    expect(mockedQuery).not.toHaveBeenCalled();
  });

  it("rejects binding to a profile unavailable to the session user", async () => {
    mockedQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] });

    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      body: JSON.stringify({ name: "automation", profileId }),
    }));

    expect(response.status).toBe(404);
  });

  it.each([[1, 200], [0, 404]])("scopes revocation to the owner (%i matches)", async (rowCount, status) => {
    mockedQuery.mockResolvedValueOnce({ rows: [], rowCount, command: "UPDATE", oid: 0, fields: [] });

    const response = await revoke(new Request("http://test", { method: "POST", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: keyId }) });

    expect(response.status).toBe(status);
    expect(mockedQuery.mock.calls[0]?.[1]).toEqual([keyId, owner]);
  });

  it("exposes profileDisabledAt when listing keys bound to a disabled profile", async () => {
    const disabledAt = new Date("2026-12-01T08:00:00.000Z");
    mockedQuery.mockResolvedValueOnce({
      rows: [{ ...keyRow, profileId, profileName: "archived-bucket", profileDisabledAt: disabledAt }],
      rowCount: 1,
      command: "SELECT",
      oid: 0,
      fields: [],
    });

    const response = await GET();
    const { keys } = await response.json();

    expect(mockedQuery.mock.calls[0]?.[0]).toContain('p.disabled_at AS "profileDisabledAt"');
    expect(keys[0]?.profileDisabledAt).toBe(disabledAt.toISOString());
  });
});

describe("API key UI status and profile label helpers", () => {
  const now = new Date("2026-12-01T12:00:00.000Z").getTime();

  it("computes active, expired, and profile-disabled statuses with disabled taking precedence", () => {
    expect(
      apiKeyStatus({ profileId: null, profileDisabledAt: null, expiresAt: null }, now)
    ).toBe("active");
    expect(
      apiKeyStatus(
        { profileId: null, profileDisabledAt: null, expiresAt: "2026-12-01T11:59:59.000Z" },
        now
      )
    ).toBe("expired");
    expect(
      apiKeyStatus(
        {
          profileId,
          profileDisabledAt: "2026-12-01T10:00:00.000Z",
          expiresAt: "2026-12-01T11:00:00.000Z",
        },
        now
      )
    ).toBe("profile-disabled");
  });

  it("distinguishes unbound keys from bound keys and prefers live profile names", () => {
    expect(apiKeyProfileLabel({ profileId: null, profileName: null }, [])).toBe(
      "Any enabled profile"
    );
    expect(
      apiKeyProfileLabel(
        { profileId, profileName: "old-name" },
        [{ id: profileId, name: "renamed-profile" }]
      )
    ).toBe("renamed-profile");
    expect(
      apiKeyProfileLabel({ profileId, profileName: "disabled-profile" }, [])
    ).toBe("disabled-profile");
    expect(apiKeyProfileLabel({ profileId, profileName: null }, [])).toBe(
      profileId
    );
  });
});
