import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { decodeJwt, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { HttpError, requireJsonContentType } from "@/lib/api";
import { query } from "@/lib/db";
import { getAppConfig } from "@/lib/env";

const peerPath = "/api/federation/v1/profile-invites";
const lifetime = 60;
const clockTolerance = 5;
const peerConfig = z.record(z.string(), z.string().regex(/^[\da-f]{64}$/i));
const accountPattern = /^[A-Za-z0-9_-]{43}$/;

export function profileInstanceOrigin() {
  return new URL(getAppConfig().publicAppUrl).origin;
}

function digest(text: string) {
  return createHash("sha256").update(text).digest("base64url");
}

function configuredPeer(origin: string) {
  const config = process.env.PROFILE_SHARE_PEERS?.trim();
  if (!config) return undefined;
  const localOrigin = profileInstanceOrigin();
  const peers = new Map<string, Buffer>();
  const secrets = new Set<string>();
  try {
    for (const [address, hex] of Object.entries(peerConfig.parse(JSON.parse(config)))) {
      const peer = new URL(address);
      const secret = hex.toLowerCase();
      if (!localOrigin.startsWith("https://") || peer.protocol !== "https:" || address !== peer.origin ||
        peer.origin === localOrigin || secrets.has(secret)) {
        throw new Error("Invalid peer origin or key");
      }
      peers.set(peer.origin, Buffer.from(secret, "hex"));
      secrets.add(secret);
    }
  } catch {
    throw new HttpError(500, "Invalid PROFILE_SHARE_PEERS configuration");
  }
  return peers.get(origin);
}

export async function verifyProfilePeer(request: Request) {
  const token = /^Bearer ([\w.-]{1,2048})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new HttpError(401, "Invalid profile peer signature");
  let origin: string;
  let account: string;
  let id: string;
  let expiresAt: number;
  let inputHash: unknown;
  try {
    origin = z.string().parse(decodeJwt(token).iss);
    const key = configuredPeer(origin);
    if (!key) throw new Error("Unknown peer");
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      audience: profileInstanceOrigin() + peerPath,
      issuer: origin,
      maxTokenAge: lifetime,
      clockTolerance,
      requiredClaims: ["sub", "exp", "jti"],
    });
    if (payload.method !== request.method) throw new Error("Different request method");
    account = z.string().regex(accountPattern).parse(payload.sub);
    id = z.uuid().parse(payload.jti);
    expiresAt = Math.min(z.number().parse(payload.exp), z.number().parse(payload.iat) + lifetime);
    inputHash = payload.inputHash;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, "Invalid profile peer signature");
  }

  const writing = request.method === "POST";
  if (writing) requireJsonContentType(request);
  const input = writing ? await request.text() : new URL(request.url).searchParams.get("input");
  if (!input || digest(input) !== inputHash) throw new HttpError(401, "Invalid profile peer signature");
  let payload: unknown;
  try {
    payload = JSON.parse(input);
  } catch {
    throw new HttpError(400, "Invalid peer request");
  }
  return { origin, account, payload, id, expiresAt };
}

export async function recordPeerMutation({ origin, id, expiresAt }: Awaited<ReturnType<typeof verifyProfilePeer>>) {
  const { rowCount } = await query(
    `WITH expired AS (DELETE FROM profile_peer_requests WHERE expires_at < now())
     INSERT INTO profile_peer_requests (origin, id, expires_at) VALUES ($1, $2, to_timestamp($3))
     ON CONFLICT DO NOTHING`,
    [origin, id, expiresAt + clockTolerance],
  );
  if (!rowCount) throw new HttpError(409, "This peer request was already processed");
}

export async function callProfilePeer<T>(origin: string, sub: string, method: "GET" | "POST", payload: object, timeoutMs = 8000) {
  const key = configuredPeer(origin);
  if (!key) throw new HttpError(400, "This S3 Signer instance is not configured as a profile-sharing peer");
  const endpoint = new URL(peerPath, origin);
  const input = JSON.stringify(payload);
  const { oidcIssuer, oidcClientId } = getAppConfig();
  const account = digest(JSON.stringify([oidcIssuer, oidcClientId, sub]));
  const token = await new SignJWT({ method, inputHash: digest(input) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(profileInstanceOrigin())
    .setAudience(endpoint.href)
    .setSubject(account)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${lifetime}s`)
    .sign(key);
  if (method === "GET") endpoint.searchParams.set("input", input);
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(endpoint, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...(method === "POST" ? { body: input } : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    data = await response.json();
  } catch {
    throw new HttpError(502, "Could not reach the sharing instance");
  }
  if (!response.ok) {
    const message = z.object({ message: z.string().max(300) }).safeParse(data).data?.message;
    throw new HttpError(response.status, message ?? "The sharing instance rejected the request");
  }
  return data as T;
}
