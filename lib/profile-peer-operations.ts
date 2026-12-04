import "server-only";

import { z } from "zod";
import { HttpError } from "@/lib/api";
import { createArchiveLink, createDownloadLink } from "@/lib/create-links";
import { invitationTokenPattern } from "@/lib/invitation-types";
import { cleanupLinks, deleteLink, getLink, listLinks } from "@/lib/link-management";
import { readRemoteInvitation, requestRemoteInvitation, requireRemoteProfile } from "@/lib/profile-invitations";
import { listObjects } from "@/lib/s3";
import { createArchiveSchema, createLinkSchema, listObjectsSchema } from "@/lib/validators";

const claimId = z.uuid();
export const peerReadSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), claimId }),
  z.object({ action: z.literal("objects"), claimId, ...listObjectsSchema.omit({ profileId: true }).shape }),
  z.object({ action: z.literal("history"), claimId }),
  z.object({ action: z.literal("link"), claimId, linkId: z.uuid() }),
]);
export const peerWriteSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), token: z.string().regex(invitationTokenPattern), name: z.string().trim().min(1).max(255) }),
  z.object({ action: z.literal("single"), claimId, ...createLinkSchema.omit({ profileId: true }).shape }),
  z.object({ action: z.literal("archive"), claimId, ...createArchiveSchema.omit({ profileId: true }).shape }),
  z.object({ action: z.literal("delete"), claimId, linkId: z.uuid() }),
  z.object({ action: z.literal("cleanup"), claimId }),
]);

export async function readProfilePeer(origin: string, account: string, input: z.infer<typeof peerReadSchema>) {
  const { claimId } = input;
  if (input.action === "objects") {
    return listObjects(await requireRemoteProfile(origin, account, claimId), input);
  }
  const { claim, granted } = await readRemoteInvitation(origin, account, claimId);
  if (input.action === "status") return claim;
  if (input.action === "history") return { links: granted ? await listLinks({ claimId }) : [] };
  if (!granted) throw new HttpError(404, "Download link not found");
  return { link: await getLink({ claimId }, input.linkId) };
}

export async function writeProfilePeer(origin: string, account: string, input: z.infer<typeof peerWriteSchema>) {
  switch (input.action) {
    case "request": return requestRemoteInvitation(origin, account, input.name, input.token);
    case "single": return createDownloadLink(await requireRemoteProfile(origin, account, input.claimId), input);
    case "archive": return createArchiveLink(await requireRemoteProfile(origin, account, input.claimId), input);
    case "delete": {
      const { granted } = await readRemoteInvitation(origin, account, input.claimId);
      if (!granted) throw new HttpError(404, "Download link not found");
      await deleteLink({ claimId: input.claimId }, input.linkId);
      return { ok: true };
    }
    case "cleanup": {
      const { granted } = await readRemoteInvitation(origin, account, input.claimId);
      return { deletedCount: granted ? await cleanupLinks({ claimId: input.claimId }) : 0 };
    }
  }
}
