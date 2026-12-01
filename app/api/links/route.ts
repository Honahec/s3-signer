import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { readJson, jsonError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { mapLink, query } from "@/lib/db";
import { publicLink } from "@/lib/serializers";
import { createDownloadLink } from "@/lib/create-links";
import { requireActiveProfile } from "@/lib/link-profiles";
import { createLinkSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

export async function GET() {
  try {
    const user = await requireUser();
    const result = await query(
      `SELECT l.*, p.disabled_at AS profile_disabled_at
       FROM download_links l
       JOIN oss_profiles p ON p.id = l.oss_profile_id
       WHERE l.owner_sub = $1 AND l.deleted_at IS NULL
       ORDER BY l.created_at DESC
       LIMIT 100`,
      [user.id]
    );

    return NextResponse.json({
      links: result.rows.map((row) =>
        publicLink(mapLink(row), row.profile_disabled_at)
      ),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const payload = createLinkSchema.parse(await readJson(request));
    const profile = await requireActiveProfile(user.id, payload.profileId);
    return NextResponse.json(await createDownloadLink(profile, payload), { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
