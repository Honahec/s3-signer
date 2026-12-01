import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { readJson, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createArchiveLink } from "@/lib/create-links";
import { requireActiveProfile } from "@/lib/link-profiles";
import { createArchiveSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const payload = createArchiveSchema.parse(await readJson(request));
    const profile = await requireActiveProfile(user.id, payload.profileId);
    return NextResponse.json(await createArchiveLink(profile, payload), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
