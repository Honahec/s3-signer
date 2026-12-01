import { NextResponse } from "next/server";
import { z } from "zod";
import { apiKeyError, requireApiKey } from "@/lib/api-keys";
import { deleteLink, getLink } from "@/lib/links";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const key = await requireApiKey(request);
    const id = z.uuid().parse((await context.params).id);
    return NextResponse.json(
      { link: await getLink(key, id) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return apiKeyError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const key = await requireApiKey(request);
    const id = z.uuid().parse((await context.params).id);
    await deleteLink(key, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiKeyError(error);
  }
}
