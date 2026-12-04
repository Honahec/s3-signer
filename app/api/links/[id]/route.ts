import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getImportedLink, isImportedProfile } from "@/lib/imported-profiles";
import { getLink } from "@/lib/link-management";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET");

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const id = (await context.params).id;
    const link = await (isImportedProfile(id) ? getImportedLink(user.id, id) : getLink(user.id, id));
    return NextResponse.json({ link });
  } catch (error) {
    return jsonError(error);
  }
}
