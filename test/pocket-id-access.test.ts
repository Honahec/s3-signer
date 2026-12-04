import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { getAppConfig } from "@/lib/env";
import { hasPocketIdAccess, verifyPocketIdLogout } from "@/lib/pocket-id-access";

vi.mock("server-only", () => ({}));

const config: ReturnType<typeof getAppConfig> = {
  oidcIssuer: "https://issuer.test",
  oidcClientId: "signer",
  oidcAdminGroups: ["signer", "backup"],
  pocketIdApiKey: "fixture-key",
  authSecret: "fixture-secret",
  authUrl: "https://signer.test",
  oidcClientSecret: "fixture-client-secret",
  oidcAccessAdminToken: undefined,
  oidcAccessRecheckSeconds: 300,
  databaseUrl: "postgres://fixture",
  publicAppUrl: "https://signer.test",
  publicDownloadBaseUrl: "https://signer.test/download",
  signedUrlTtlSeconds: 60,
};

describe("Pocket ID logout token verification", () => {
  const events = { "http://schemas.openid.net/event/backchannel-logout": {} };
  let issuer: string;
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const keys = await generateKeyPair("RS256");
    privateKey = keys.privateKey;
    const jwk = await exportJWK(keys.publicKey);
    server = createServer((_request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ keys: [{ ...jwk, kid: "fixture" }] }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  async function signed(claims: Record<string, unknown> = {}, audience = config.oidcClientId) {
    return new SignJWT({ events, ...claims })
      .setProtectedHeader({ alg: "RS256", typ: "logout+jwt", kid: "fixture" })
      .setIssuer(issuer)
      .setSubject("fixture-user")
      .setAudience(audience)
      .setJti("fixture-notification")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
  }

  it("accepts a signed sub-only notification without a nonce", async () => {
    const token = await signed();
    await expect(verifyPocketIdLogout(token, { ...config, oidcIssuer: issuer })).resolves.toMatchObject({
      sub: "fixture-user", jti: "fixture-notification", events,
    });
  });

  it("rejects tokens for another client and tokens with a nonce", async () => {
    const tokens = [await signed({}, "another-client"), await signed({ nonce: "fixture" })];
    for (const token of tokens) {
      await expect(verifyPocketIdLogout(token, { ...config, oidcIssuer: issuer })).rejects.toMatchObject({
        status: 400,
      });
    }
  });
});

describe("Pocket ID access lookup", () => {
  afterEach(() => vi.unstubAllGlobals());

  function setupLookup(groups: { id: string; name: string }[], authorized: boolean) {
    const fetcher = vi.fn(async (url: string) => {
      const request = new URL(url);
      switch (request.pathname) {
        case "/api/users/fixture-user":
          return Response.json({ disabled: false, userGroups: groups });
        case "/api/oidc/clients/signer":
          return Response.json({ isGroupRestricted: true, allowedUserGroups: [{ id: "a" }, { id: "b" }] });
        case "/api/oidc/users/fixture-user/authorized-clients":
          return Response.json({
            data: request.searchParams.get("pagination[page]") === "2" && authorized
              ? [{ client: { id: "signer" } }]
              : [],
            pagination: { totalPages: 2 },
          });
        default:
          throw new Error("Unexpected URL");
      }
    });
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  }

  it("keeps access through another allowed group and reads the complete consent list", async () => {
    const fetcher = setupLookup([{ id: "b", name: "backup" }], true);
    await expect(hasPocketIdAccess(config, "fixture-user")).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("denies users who lost their last group or revoked consent", async () => {
    const fetcher = setupLookup([{ id: "c", name: "other" }], true);
    await expect(hasPocketIdAccess(config, "fixture-user")).resolves.toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(2);
    setupLookup([{ id: "a", name: "signer" }], false);
    await expect(hasPocketIdAccess(config, "fixture-user")).resolves.toBe(false);
  });

  it("treats an upstream error as a failed lookup", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({}, { status: 403 })));
    await expect(hasPocketIdAccess(config, "fixture-user")).rejects.toThrow("Pocket ID returned HTTP 403");
  });
});
