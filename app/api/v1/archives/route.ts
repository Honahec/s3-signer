import { POST as postArchive } from "@/app/api/archives/route";
import { readJson } from "@/lib/api";
import { apiKeyError, requireApiKey } from "@/lib/api-keys";
import { resolveLinkProfile } from "@/lib/link-profiles";
import { createV1ArchiveSchema } from "@/lib/validators";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const key = await requireApiKey(request);
    const payload = createV1ArchiveSchema.parse(await readJson(request));
    const profile = await resolveLinkProfile(key, payload.profile);
    const response = await postArchive(request, {
      automation: { profile, payload: { ...payload, profileId: profile.id } },
    });
    if (!response.ok) response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiKeyError(error);
  }
}
