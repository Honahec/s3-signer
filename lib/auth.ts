import "server-only";

import { getServerSession } from "next-auth";
import type { NextAuthOptions, Profile, Session } from "next-auth";
import type { JWT } from "next-auth/jwt";
import { HttpError } from "@/lib/api";
import { getDevBypassUser } from "@/lib/dev-auth";
import { getAppConfig } from "@/lib/env";
import { isCurrentSession, startOidcSession } from "@/lib/oidc-user-access";

interface PocketIdProfile extends Profile {
  preferred_username?: string;
  username?: string;
  picture?: string;
  groups?: string[] | string;
}

function profileGroups(profile?: PocketIdProfile | null) {
  const groups = profile?.groups;
  if (Array.isArray(groups)) {
    return groups.filter((group): group is string => typeof group === "string");
  }
  if (typeof groups === "string") {
    return groups
      .split(/[,\s]+/)
      .map((group) => group.trim())
      .filter(Boolean);
  }
  return [];
}

function hasAdminGroup(groups: string[]) {
  const allowed = new Set(getAppConfig().oidcAdminGroups);
  return groups.some((group) => allowed.has(group));
}

export function getAuthOptions(): NextAuthOptions {
  const config = getAppConfig();

  return {
    secret: config.authSecret,
    session: {
      strategy: "jwt",
    },
    providers: [
      {
        id: "pocketid",
        name: "PocketID",
        type: "oauth",
        wellKnown: `${config.oidcIssuer}/.well-known/openid-configuration`,
        clientId: config.oidcClientId,
        clientSecret: config.oidcClientSecret,
        authorization: {
          params: {
            scope: "openid profile email groups",
          },
        },
        idToken: true,
        checks: ["pkce", "state"],
        profile(profile: PocketIdProfile) {
          if (!profile.sub) {
            throw new Error("OIDC profile is missing sub");
          }

          return {
            id: profile.sub,
            name: profile.name ?? profile.preferred_username ?? profile.username,
            email: profile.email,
            image: profile.picture,
            groups: profileGroups(profile),
          };
        },
      },
    ],
    callbacks: {
      async signIn({ profile, user }) {
        const pocketProfile = profile as PocketIdProfile | undefined;
        if (!pocketProfile?.sub || !hasAdminGroup(profileGroups(pocketProfile))) return false;
        const username = (pocketProfile.preferred_username ?? pocketProfile.username)?.trim();
        const name = pocketProfile.name?.trim();
        const displayName = name && username && name !== username
          ? `${name} (@${username})`
          : username || name || pocketProfile.sub;
        const version = await startOidcSession(config, pocketProfile.sub, displayName);
        if (version === null) return false;
        user.oidcSessionVersion = version;
        return true;
      },
      async jwt({ token, profile, user }) {
        const pocketProfile = profile as PocketIdProfile | undefined;
        if (pocketProfile?.sub && user) {
          token.sub = pocketProfile.sub;
          token.groups = profileGroups(pocketProfile);
          token.oidcIssuer = config.oidcIssuer;
          token.oidcClientId = config.oidcClientId;
          token.oidcSessionVersion = user.oidcSessionVersion;
        }
        if (user?.name) {
          token.name = user.name;
        }
        return token;
      },
      async session({ session, token }) {
        if (!token.sub || !hasAdminGroup(token.groups ?? []) ||
          (token.oidcIssuer !== undefined && token.oidcIssuer !== config.oidcIssuer) ||
          (token.oidcClientId !== undefined && token.oidcClientId !== config.oidcClientId) ||
          !(await isCurrentSession(
            [config.oidcIssuer, config.oidcClientId, token.sub],
            token.oidcSessionVersion ?? 0,
            token.name?.trim() || token.sub,
          ))) {
          return { expires: session.expires };
        }
        return attachTokenToSession(session, token);
      },
    },
  };
}

function attachTokenToSession(session: Session, token: JWT) {
  if (session.user) {
    session.user.id = token.sub ?? "";
    session.user.groups = Array.isArray(token.groups) ? token.groups : [];
    session.user.oidcSessionVersion = token.oidcSessionVersion;
  }

  return session;
}

export async function requireUser() {
  const devUser = getDevBypassUser();
  if (devUser) {
    return devUser;
  }

  return requireSessionUser();
}

export async function requireSessionUser() {
  const session = await getServerSession(getAuthOptions());
  const user = session?.user;

  if (!user?.id) {
    throw new HttpError(401, "Unauthorized");
  }

  if (!hasAdminGroup(user.groups ?? [])) {
    throw new HttpError(403, "Forbidden");
  }

  return {
    id: user.id,
    name: user.name ?? user.email ?? "User",
    email: user.email ?? null,
    groups: user.groups ?? [],
    oidcSessionVersion: user.oidcSessionVersion ?? 0,
  };
}
