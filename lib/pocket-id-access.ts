import "server-only";

import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import { z } from "zod";
import { HttpError } from "@/lib/api";
import { getAppConfig } from "@/lib/env";

type AppConfig = ReturnType<typeof getAppConfig>;

export const oidcSubject = z.string().min(1).max(255)
  .refine((value) => !/[\\/\\%]/.test(value) && value !== "." && value !== "..");
const group = z.object({ id: z.string(), name: z.string() });
const user = z.object({ disabled: z.boolean(), userGroups: z.array(group).nullable() });
const client = z.object({
  isGroupRestricted: z.boolean(),
  allowedUserGroups: z.array(z.object({ id: z.string() })).nullable(),
});
const authorizedClients = z.object({
  data: z.array(z.object({ client: z.object({ id: z.string() }) })).nullable(),
  pagination: z.object({ totalPages: z.number().int().nonnegative() }),
});
const logoutEvent = "http://schemas.openid.net/event/backchannel-logout";
const logoutClaims = z.object({
  sub: oidcSubject,
  exp: z.number().int(),
  jti: z.string().min(1).max(255),
  events: z.object({ [logoutEvent]: z.record(z.string(), z.unknown()) }),
  nonce: z.undefined().optional(),
});

const jwksByIssuer = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export class PocketIdLookupError extends Error {}

export async function verifyPocketIdLogout(token: string, config: AppConfig) {
  let jwks = jwksByIssuer.get(config.oidcIssuer);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${config.oidcIssuer}/.well-known/jwks.json`));
    jwksByIssuer.set(config.oidcIssuer, jwks);
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.oidcIssuer,
      audience: config.oidcClientId,
      typ: "logout+jwt",
      maxTokenAge: 120,
      clockTolerance: 10,
    });
    return logoutClaims.parse(payload);
  } catch (error) {
    if (error instanceof errors.JWKSTimeout || error instanceof TypeError ||
      (error instanceof errors.JOSEError && error.code === "ERR_JOSE_GENERIC")) {
      throw new HttpError(503, "Pocket ID signing keys are unavailable");
    }
    throw new HttpError(400, "Invalid logout token");
  }
}

async function readPocketId<T>(
  config: AppConfig,
  path: string,
  schema: z.ZodType<T>,
  signal: AbortSignal,
  missing?: (error: { code: string; details?: { resource?: string } }) => boolean,
): Promise<T | null> {
  try {
    const response = await fetch(`${config.oidcIssuer}/api/${path}`, {
      headers: { "X-API-KEY": config.pocketIdApiKey ?? "", Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (response.status === 404 && missing) {
      const result = z.object({
        code: z.string(),
        details: z.object({ resource: z.string().optional() }).optional(),
      }).safeParse(await response.json());
      if (result.success && missing(result.data)) return null;
    }
    if (!response.ok) throw new PocketIdLookupError(`Pocket ID returned HTTP ${response.status}`);
    return schema.parse(await response.json());
  } catch (error) {
    if (error instanceof PocketIdLookupError) throw error;
    throw new PocketIdLookupError("Could not read Pocket ID authorization");
  }
}

export async function hasPocketIdAccess(config: AppConfig, ownerSub: string) {
  if (!config.pocketIdApiKey || !oidcSubject.safeParse(ownerSub).success) {
    throw new PocketIdLookupError("Pocket ID access lookup is unavailable");
  }
  const signal = AbortSignal.timeout(5_000);
  const userId = encodeURIComponent(ownerSub);
  const clientId = encodeURIComponent(config.oidcClientId);
  const [account, application] = await Promise.all([
    readPocketId(config, `users/${userId}`, user, signal, (error) => error.code === "user_not_found"),
    readPocketId(config, `oidc/clients/${clientId}`, client, signal,
      (error) => error.code === "not_found" && error.details?.resource === "OIDC client"),
  ]);
  if (!account || account.disabled || !application) return false;

  const groups = account.userGroups ?? [];
  if (!groups.some((membership) => config.oidcAdminGroups.includes(membership.name))) return false;
  if (application.isGroupRestricted && !application.allowedUserGroups?.some(
    (allowed) => groups.some((membership) => membership.id === allowed.id)
  )) return false;

  for (let page = 1; ; page += 1) {
    const grants = await readPocketId(
      config,
      `oidc/users/${userId}/authorized-clients?pagination[page]=${page}&pagination[limit]=100`,
      authorizedClients,
      signal,
    );
    if (grants?.data?.some((grant) => grant.client.id === config.oidcClientId)) return true;
    if (!grants || page >= grants.pagination.totalPages) return false;
  }
}
