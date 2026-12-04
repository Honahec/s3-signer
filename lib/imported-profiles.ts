import "server-only";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "@/lib/api";
import { query } from "@/lib/db";
import { getAppConfig } from "@/lib/env";
import {
  invitationPath, invitationTokenPattern, type IncomingProfileInvitation,
} from "@/lib/invitation-types";
import { acceptLocalInvitation } from "@/lib/profile-invitations";
import { callProfilePeer, profileInstanceOrigin } from "@/lib/profile-peer";
import type { LinkResponse, ObjectInfo, RemoteOssProfile } from "@/lib/types";
import type { createDashboardArchiveSchema, createDashboardLinkSchema, listObjectsSchema } from "@/lib/validators";

const remoteClaimSchema = z.object({
  id: z.uuid(), profileName: z.string(), sharedBy: z.string(), bucket: z.string().nullable(),
  status: z.enum(["pending", "accepted", "declined", "expired", "exhausted", "revoked", "unavailable"]),
});

interface ImportedProfile {
  id: string;
  source_origin: string;
  claim_id: string;
  profile_name: string;
}

function importScope(userSub: string) {
  const { oidcIssuer, oidcClientId } = getAppConfig();
  return [oidcIssuer, oidcClientId, userSub];
}

const ownedImports = `SELECT id, source_origin, claim_id, profile_name FROM profile_invite_imports
  WHERE issuer = $1 AND client_id = $2 AND owner_sub = $3`;

async function listImports(userSub: string) {
  return (await query<ImportedProfile>(`${ownedImports} ORDER BY created_at DESC`, importScope(userSub))).rows;
}

async function getImport(userSub: string, profileId: string) {
  const id = z.uuid().safeParse(profileId.slice(7)).data;
  if (!id) throw new HttpError(404, "Imported profile not found");
  const { rows: [item] } = await query<ImportedProfile>(`${ownedImports} AND id = $4`, [...importScope(userSub), id]);
  if (!item) throw new HttpError(404, "Imported profile not found");
  return item;
}

export function isImportedProfile(profileId: string) {
  return profileId.startsWith("remote-");
}

export async function acceptInvitationUrl(user: { id: string; name: string }, value: string) {
  const url = URL.parse(value);
  const token = url?.hash.slice(1);
  if (!url || url.username || url.password || url.pathname !== invitationPath || url.search || !token || !invitationTokenPattern.test(token)) {
    throw new HttpError(400, "Enter a valid S3 Signer invitation link");
  }
  if (url.origin === profileInstanceOrigin()) return acceptLocalInvitation(user.id, token);
  const claim = remoteClaimSchema.safeParse(await callProfilePeer(url.origin, user.id, "POST", {
    action: "request", token, name: user.name.trim().slice(0, 255) || user.id,
  }));
  if (!claim.success) throw new HttpError(502, "The sharing instance returned an invalid invitation response");
  await query(
    `INSERT INTO profile_invite_imports (id, issuer, client_id, owner_sub, source_origin, claim_id, profile_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (issuer, client_id, owner_sub, source_origin, claim_id) DO NOTHING`,
    [randomUUID(), ...importScope(user.id), url.origin, claim.data.id, claim.data.profileName],
  );
  return { status: claim.data.status, remote: true as const };
}

export async function listImportedProfiles(userSub: string) {
  const imports: IncomingProfileInvitation[] = [];
  const profiles: RemoteOssProfile[] = [];
  const entries = await listImports(userSub);
  const results = await Promise.allSettled(entries.map((item) =>
    callProfilePeer(item.source_origin, userSub, "GET", { action: "status", claimId: item.claim_id }),
  ));
  for (const [index, item] of entries.entries()) {
    const result = results[index];
    const claim = result.status === "fulfilled" ? remoteClaimSchema.safeParse(result.value).data : undefined;
    const profileName = claim?.profileName ?? item.profile_name;
    const id = `remote-${item.id}`;
    imports.push({ id, profileName, sourceOrigin: item.source_origin, status: claim?.status ?? "unavailable" });
    if (claim?.status === "accepted" && claim.bucket !== null) {
      profiles.push({
        id, name: profileName, bucket: claim.bucket, endpoint: item.source_origin, isDefault: false,
        sharedBy: claim.sharedBy, sourceOrigin: item.source_origin,
      });
    }
  }
  return { imports, profiles };
}

export async function listImportedObjects(userSub: string, { profileId, query, continuationToken }: z.infer<typeof listObjectsSchema>) {
  const item = await getImport(userSub, profileId);
  return callProfilePeer<{ objects: ObjectInfo[]; isTruncated: boolean; nextContinuationToken?: string }>(
    item.source_origin, userSub, "GET", { action: "objects", claimId: item.claim_id, query, continuationToken }, 30000,
  );
}

function importedLink(item: ImportedProfile, link: LinkResponse): LinkResponse {
  return { ...link, id: `remote-${item.id}.${link.id}`, profileId: `remote-${item.id}` };
}

export async function createImportedLink(
  userSub: string,
  input: { action: "single"; payload: z.infer<typeof createDashboardLinkSchema> } |
    { action: "archive"; payload: z.infer<typeof createDashboardArchiveSchema> },
) {
  const { profileId, ...options } = input.payload;
  const item = await getImport(userSub, profileId);
  const { link, url } = await callProfilePeer<{ link: LinkResponse; url: string }>(item.source_origin, userSub, "POST", {
    ...options, action: input.action, claimId: item.claim_id,
  }, input.action === "archive" ? 300000 : 8000);
  return { link: importedLink(item, link), url };
}

async function importedLinkScope(userSub: string, id: string) {
  const [profileId, rawId, ...rest] = id.split(".");
  const linkId = z.uuid().safeParse(rawId).data;
  if (!linkId || rest.length) throw new HttpError(404, "Download link not found");
  return { item: await getImport(userSub, profileId), linkId };
}

export async function getImportedLink(userSub: string, id: string) {
  const { item, linkId } = await importedLinkScope(userSub, id);
  const { link } = await callProfilePeer<{ link: LinkResponse }>(item.source_origin, userSub, "GET", {
    action: "link", claimId: item.claim_id, linkId,
  });
  return importedLink(item, link);
}

export async function deleteImportedLink(userSub: string, id: string) {
  const { item, linkId } = await importedLinkScope(userSub, id);
  await callProfilePeer(item.source_origin, userSub, "POST", { action: "delete", claimId: item.claim_id, linkId }, 30000);
}

export async function listImportedLinks(userSub: string) {
  const items = await listImports(userSub);
  const results = await Promise.allSettled(items.map(async (item) => {
    const { links } = await callProfilePeer<{ links: LinkResponse[] }>(item.source_origin, userSub, "GET", {
      action: "history", claimId: item.claim_id,
    });
    return links.map((link) => importedLink(item, link));
  }));
  const links: LinkResponse[] = [];
  const unavailableSources = new Set<string>();
  for (const [index, result] of results.entries()) {
    if (result.status === "fulfilled") links.push(...result.value);
    else unavailableSources.add(items[index].source_origin);
  }
  return { links, unavailableSources: [...unavailableSources] };
}

export async function cleanupImportedLinks(userSub: string) {
  const items = await listImports(userSub);
  const results = await Promise.allSettled(items.map((item) => callProfilePeer<{ deletedCount: number }>(item.source_origin, userSub, "POST", {
    action: "cleanup", claimId: item.claim_id,
  }, 300000)));
  let deletedCount = 0;
  let unavailable = false;
  for (const result of results) {
    if (result.status === "fulfilled") deletedCount += result.value.deletedCount;
    else unavailable = true;
  }
  return { deletedCount, unavailable };
}
