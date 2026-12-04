import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, requireJsonContentType } from "@/lib/api";
import { requireSessionUser } from "@/lib/auth";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { createProfileInvitation, decideRemoteInvitation, listProfileInvitations, revokeProfileInvitation } from "@/lib/profile-invitations";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

type Context = { params: Promise<{ id: string }> };
const settings = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), expiresInSeconds: z.int().min(60).max(365 * 86400), maxUses: z.int().min(1).max(1000000) }),
  z.object({ action: z.literal("revoke-invitation"), inviteId: z.uuid() }),
  z.object({ action: z.enum(["approve", "decline", "revoke"]), claimId: z.uuid() }),
]);

export async function GET(_request: Request, context: Context) {
  try {
    const user = await requireSessionUser();
    const id = z.uuid().parse((await context.params).id);
    return NextResponse.json(await listProfileInvitations(user.id, id), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const user = await requireSessionUser();
    requireJsonContentType(request);
    const id = z.uuid().parse((await context.params).id);
    const input = settings.parse(await readJson(request));
    if (input.action === "create") {
      const created = await createProfileInvitation(user.id, id, input.expiresInSeconds, input.maxUses);
      return NextResponse.json(created, { status: 201, headers: { "Cache-Control": "no-store" } });
    }
    if (input.action === "revoke-invitation") await revokeProfileInvitation(user.id, id, input.inviteId);
    else await decideRemoteInvitation(user.id, id, input.claimId, input.action);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
