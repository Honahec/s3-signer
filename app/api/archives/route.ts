import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { readJson, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createArchiveLink } from "@/lib/create-links";
import { createImportedLink, isImportedProfile } from "@/lib/imported-profiles";
import { requireUsableProfile } from "@/lib/profile-shares";
import { createDashboardArchiveSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const payload = createDashboardArchiveSchema.parse(await readJson(request));
    if (isImportedProfile(payload.profileId)) {
      return NextResponse.json(await createImportedLink(user.id, { action: "archive", payload }), { status: 201 });
    }
    const profile = await requireUsableProfile(user.id, payload.profileId);
    return NextResponse.json(await createArchiveLink(profile, payload), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
