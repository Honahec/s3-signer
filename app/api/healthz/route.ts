import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { ensureDatabase } from "@/lib/db";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET");

export async function GET() {
  await ensureDatabase();
  return NextResponse.json({ ok: true });
}
