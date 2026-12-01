import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteLink, getLink } from "@/lib/link-management";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const scope = { ownerSub: (await requireUser()).id, profileId: null };
    const id = (await context.params).id;
    const link = await getLink(scope, id);
    return NextResponse.json({ link });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const scope = { ownerSub: (await requireUser()).id, profileId: null };
    const id = (await context.params).id;
    await deleteLink(scope, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
