import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { cleanupLinks } from "@/lib/link-management";

export const runtime = "nodejs";

export async function POST() {
  try {
    const user = await requireUser();
    const deletedCount = await cleanupLinks(user.id);
    return NextResponse.json({ deletedCount });
  } catch (error) {
    return jsonError(error);
  }
}
