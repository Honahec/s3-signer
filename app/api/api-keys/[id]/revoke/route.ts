import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireJsonContentType } from "@/lib/api";
import { revokeApiKey } from "@/lib/api-keys";
import { requireSessionUser } from "@/lib/auth";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireSessionUser();
    requireJsonContentType(request);
    const id = z.uuid().parse((await context.params).id);
    await revokeApiKey(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
