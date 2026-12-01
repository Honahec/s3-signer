import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiKey, apiKeyError } from "@/lib/api-keys";
import { deleteLink, getLink } from "@/lib/link-management";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const scope = await requireApiKey(request);
    const id = z.uuid().parse((await context.params).id);
    const link = await getLink(scope, id);
    return NextResponse.json({ link }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiKeyError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const scope = await requireApiKey(request);
    const id = z.uuid().parse((await context.params).id);
    await deleteLink(scope, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiKeyError(error);
  }
}
