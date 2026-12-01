import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiKey, apiKeyError } from "@/lib/api-keys";
import { deleteLink } from "@/lib/link-management";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const scope = await requireApiKey(request);
    const id = z.uuid().parse((await context.params).id);
    await deleteLink(scope, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiKeyError(error);
  }
}
