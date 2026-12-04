import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { cleanupImportedLinks } from "@/lib/imported-profiles";
import { cleanupLinks } from "@/lib/link-management";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

export async function POST() {
  try {
    const user = await requireUser();
    const [localCount, imported] = await Promise.all([cleanupLinks(user.id), cleanupImportedLinks(user.id)]);
    return NextResponse.json({ deletedCount: localCount + imported.deletedCount, sharingInstanceUnavailable: imported.unavailable });
  } catch (error) {
    return jsonError(error);
  }
}
