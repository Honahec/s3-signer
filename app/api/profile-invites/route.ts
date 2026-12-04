import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, jsonError, readJson, requireJsonContentType } from "@/lib/api";
import { requireSessionUser } from "@/lib/auth";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { acceptInvitationUrl } from "@/lib/imported-profiles";
import { invitationTokenPattern } from "@/lib/invitation-types";
import { previewLocalInvitation } from "@/lib/profile-invitations";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const token = request.headers.get("authorization")?.match(/^Invite ([A-Za-z0-9_-]+)$/)?.[1];
    if (!token || !invitationTokenPattern.test(token)) throw new HttpError(404, "Profile invitation not found");
    return NextResponse.json(await previewLocalInvitation(user.id, token), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    requireJsonContentType(request);
    const { url } = z.object({ url: z.string().trim().max(2048) }).parse(await readJson(request));
    return NextResponse.json(await acceptInvitationUrl(user, url));
  } catch (error) {
    return jsonError(error);
  }
}
