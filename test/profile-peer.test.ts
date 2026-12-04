import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ query: vi.fn() }));
vi.mock("@/lib/env", () => ({
  getAppConfig: () => ({ publicAppUrl: process.env.PUBLIC_APP_URL, oidcIssuer: "https://accounts.test", oidcClientId: "s3-signer" }),
}));

import { query } from "@/lib/db";
import { callProfilePeer, recordPeerMutation, verifyProfilePeer } from "@/lib/profile-peer";

const first = "https://signer-a.test";
const second = "https://signer-b.test";
const key = "3f".repeat(32);

function configure(local: string, peer: string) {
  vi.stubEnv("PUBLIC_APP_URL", local);
  vi.stubEnv("PROFILE_SHARE_PEERS", JSON.stringify({ [peer]: key }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("binds peer requests to the configured origin, recipient account, HTTP method and exact body", async () => {
  configure(first, second);
  const fetch = vi.fn<(url: URL, options: RequestInit) => Promise<Response>>()
    .mockResolvedValue(Response.json({ status: "pending" }));
  vi.stubGlobal("fetch", fetch);
  const input = { action: "request", token: "sample" };
  await callProfilePeer(second, "recipient", "POST", input);
  const [url, options] = fetch.mock.calls[0];
  expect(url.origin).toBe(second);
  expect(options.redirect).toBe("error");

  configure(second, first);
  const verified = await verifyProfilePeer(new Request(url, options));
  expect(verified).toMatchObject({ origin: first, account: expect.stringMatching(/^[\w-]{43}$/), payload: input });
  await expect(verifyProfilePeer(new Request(url, { ...options, body: JSON.stringify({ ...input, token: "different" }) })))
    .rejects.toMatchObject({ status: 401 });
  await expect(verifyProfilePeer(new Request(url, { method: "GET", headers: options.headers })))
    .rejects.toMatchObject({ status: 401 });

  vi.mocked(query).mockResolvedValueOnce({ rowCount: 0, rows: [], oid: 0, fields: [], command: "INSERT" });
  await expect(recordPeerMutation(verified)).rejects.toMatchObject({ status: 409 });

  configure("https://another-instance.test", first);
  await expect(verifyProfilePeer(new Request(url, options))).rejects.toMatchObject({ status: 401 });
});

it("makes no outbound request to a host outside the configured peers", async () => {
  configure(first, second);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(callProfilePeer("https://unpaired.test", "recipient", "POST", { action: "request" }))
    .rejects.toMatchObject({ status: 400 });
  expect(fetch).not.toHaveBeenCalled();
});
