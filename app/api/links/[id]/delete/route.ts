import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { jsonError, requireJsonContentType } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteImportedLink, isImportedProfile } from "@/lib/imported-profiles";
import { deleteLink } from "@/lib/link-management";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    requireJsonContentType(request);
    const id = (await context.params).id;
    if (isImportedProfile(id)) await deleteImportedLink(user.id, id);
    else await deleteLink(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
