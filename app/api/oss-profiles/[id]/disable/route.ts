import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { HttpError, jsonError, requireJsonContentType } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { mapProfile, withTransaction } from "@/lib/db";
import { publicProfile } from "@/lib/serializers";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    requireJsonContentType(request);
    const { id } = await context.params;

    const profile = await withTransaction(async (client) => {
      const existing = await client.query(
        "SELECT is_default FROM oss_profiles WHERE id = $1 AND owner_sub = $2 FOR UPDATE",
        [id, user.id]
      );
      if (existing.rowCount === 0) {
        throw new HttpError(404, "OSS profile not found");
      }

      const wasDefault = !!existing.rows[0].is_default;
      await client.query(
        `UPDATE oss_profiles
         SET disabled_at = COALESCE(disabled_at, now()), is_default = false, updated_at = now()
         WHERE id = $1 AND owner_sub = $2
         RETURNING *`,
        [id, user.id]
      );
      if (!wasDefault) {
        return null;
      }

      const nextDefault = await client.query(
        `UPDATE oss_profiles
         SET is_default = true, updated_at = now()
         WHERE id = (
           SELECT id FROM oss_profiles
           WHERE owner_sub = $1 AND disabled_at IS NULL
           ORDER BY created_at DESC
           LIMIT 1
         )
         RETURNING *`,
        [user.id]
      );

      return nextDefault.rowCount ? mapProfile(nextDefault.rows[0]) : null;
    });

    return NextResponse.json({
      ok: true,
      defaultProfile: profile ? publicProfile(profile) : null,
    });
  } catch (error) {
    return jsonError(error);
  }
}
