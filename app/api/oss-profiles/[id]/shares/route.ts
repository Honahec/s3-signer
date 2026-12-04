import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, readJson, requireJsonContentType } from "@/lib/api";
import { requireSessionUser } from "@/lib/auth";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { listProfileShareAccounts, shareProfile } from "@/lib/profile-shares";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

type RouteContext = { params: Promise<{ id: string }> };
const shareSchema = z.object({ recipientId: z.string().min(1).max(255) });

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireSessionUser();
    const id = z.uuid().parse((await context.params).id);
    const accounts = await listProfileShareAccounts(user.id, id);
    return NextResponse.json({ accounts }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireSessionUser();
    requireJsonContentType(request);
    const id = z.uuid().parse((await context.params).id);
    const { recipientId } = shareSchema.parse(await readJson(request));
    const shareId = await shareProfile(user.id, id, recipientId);
    return NextResponse.json({ shareId });
  } catch (error) {
    return jsonError(error);
  }
}
