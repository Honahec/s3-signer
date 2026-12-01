import { NextResponse } from "next/server";
import { readJson } from "@/lib/api";
import { apiKeyError, requireApiKey } from "@/lib/api-keys";
import { resolveLinkProfile } from "@/lib/link-profiles";
import { createArchiveLink } from "@/lib/links";
import { createV1ArchiveSchema } from "@/lib/validators";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const key = await requireApiKey(request);
    const payload = createV1ArchiveSchema.parse(await readJson(request));
    const profile = await resolveLinkProfile(key, payload.profile);
    return NextResponse.json(await createArchiveLink(profile, payload), { status: 201 });
  } catch (error) {
    return apiKeyError(error);
  }
}
