import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { readJson, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createDownloadLink } from "@/lib/create-links";
import { listLinks } from "@/lib/link-management";
import { requireUsableProfile } from "@/lib/profile-shares";
import { createLinkSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

export async function GET() {
  try {
    const user = await requireUser();
    return NextResponse.json({ links: await listLinks(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const payload = createLinkSchema.parse(await readJson(request));
    const profile = await requireUsableProfile(user.id, payload.profileId);
    return NextResponse.json(await createDownloadLink(profile, payload), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
