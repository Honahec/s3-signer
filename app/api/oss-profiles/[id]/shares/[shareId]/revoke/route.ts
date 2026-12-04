import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireJsonContentType } from "@/lib/api";
import { requireSessionUser } from "@/lib/auth";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { revokeProfileShare } from "@/lib/profile-shares";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

type RouteContext = { params: Promise<{ id: string; shareId: string }> };
const shareParams = z.object({ id: z.uuid(), shareId: z.uuid() });

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireSessionUser();
    requireJsonContentType(request);
    const { id, shareId } = shareParams.parse(await context.params);
    await revokeProfileShare(user.id, id, shareId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
