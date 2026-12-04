import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { readJson, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createDownloadLink } from "@/lib/create-links";
import { createImportedLink, isImportedProfile, listImportedLinks } from "@/lib/imported-profiles";
import { listLinks } from "@/lib/link-management";
import { requireUsableProfile } from "@/lib/profile-shares";
import { createDashboardLinkSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

export async function GET() {
  try {
    const user = await requireUser();
    const [links, imported] = await Promise.all([listLinks(user.id), listImportedLinks(user.id)]);
    const recent = [...links, ...imported.links].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
    return NextResponse.json({ links: recent.slice(0, 100), unavailableSources: imported.unavailableSources });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const payload = createDashboardLinkSchema.parse(await readJson(request));
    if (isImportedProfile(payload.profileId)) {
      return NextResponse.json(await createImportedLink(user.id, { action: "single", payload }), { status: 201 });
    }
    const profile = await requireUsableProfile(user.id, payload.profileId);
    return NextResponse.json(await createDownloadLink(profile, payload), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
