import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteLink, getLink } from "@/lib/links";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id } = await context.params;

    return NextResponse.json({ link: await getLink({ ownerSub: user.id }, id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id } = await context.params;

    await deleteLink({ ownerSub: user.id }, id);

    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
