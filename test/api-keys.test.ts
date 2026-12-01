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
  return { ...actual, query: vi.fn() };
});
import { getServerSession } from "next-auth";
import { query } from "@/lib/db";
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

  it("persists only a hash and returns the token once", async () => {
    mockedQuery.mockImplementationOnce(async (_sql, values) => ({
      rows: [{ ...keyRow, keyPrefix: values?.[3] }],
      rowCount: 1, command: "INSERT", oid: 0, fields: [],
    }));

    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      body: JSON.stringify({ name: "automation" }),
    }));
    const { key, token } = await response.json();

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(token).toMatch(/^s3s_[A-Za-z0-9_-]{43}$/);
    expect(key.keyPrefix).toBe(token.slice(0, 12));
    const params = mockedQuery.mock.calls[0]?.[1];
    expect(params).toContain(createHash("sha256").update(token).digest("hex"));
    expect(params).not.toContain(token);

    mockedQuery.mockResolvedValueOnce({ rows: [key], rowCount: 1, command: "SELECT", oid: 0, fields: [] });
    expect(await (await GET()).json()).toEqual({ keys: [key] });
    expect(key).not.toHaveProperty("keyHash");
    expect(key).not.toHaveProperty("token");
  });

  it("passes profile binding and a finite expiration to storage", async () => {
    mockedQuery.mockResolvedValueOnce({ rows: [{ ...keyRow, profileId }], rowCount: 1, command: "INSERT", oid: 0, fields: [] });

    const before = Date.now();
    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "bound", profileId, expiresInSeconds: 60 }),
    }));

    expect(response.status).toBe(201);
    expect(mockedQuery.mock.calls[0]?.[1]?.at(-2)).toBe(profileId);
    const expires = mockedQuery.mock.calls[0]?.[1]?.at(-1) as Date;
    expect(expires.getTime()).toBeGreaterThanOrEqual(before + 60_000);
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

  it("rejects binding to a profile unavailable to the session user", async () => {
    mockedQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] });

    const response = await POST(new Request("http://test/api/api-keys", {
      method: "POST",
      body: JSON.stringify({ name: "automation", profileId }),
    }));

    expect(response.status).toBe(404);
  });

  it("revokes only a key owned by the session user", async () => {
    mockedQuery.mockResolvedValueOnce({ rows: [], rowCount: 1, command: "UPDATE", oid: 0, fields: [] });

    const response = await revoke(new Request("http://test", { method: "POST", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: keyId }) });

    expect(response.status).toBe(200);
    expect(mockedQuery.mock.calls[0]?.[1]).toEqual([keyId, owner]);
  });

  it("hides another owner's key as not found", async () => {
    mockedQuery.mockResolvedValueOnce({ rows: [], rowCount: 0, command: "UPDATE", oid: 0, fields: [] });

    const response = await revoke(new Request("http://test", { method: "POST", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: keyId }) });

    expect(response.status).toBe(404);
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
