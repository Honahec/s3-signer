import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { isImportedProfile, listImportedObjects } from "@/lib/imported-profiles";
import { requireUsableProfile } from "@/lib/profile-shares";
import { listObjects } from "@/lib/s3";
import { listObjectsSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET");

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const params = listObjectsSchema.parse({
      profileId: url.searchParams.get("profileId"),
      query: url.searchParams.get("query") ?? "",
      continuationToken: url.searchParams.get("continuationToken") ?? undefined,
    });

    if (isImportedProfile(params.profileId)) return NextResponse.json(await listImportedObjects(user.id, params));
    const profile = await requireUsableProfile(user.id, params.profileId);
    return NextResponse.json(await listObjects(profile, params));
  } catch (error) {
    return jsonError(error);
  }
}
