import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { jsonError, readJson } from "@/lib/api";
import { createApiKey, listApiKeys } from "@/lib/api-keys";
import { requireSessionUser } from "@/lib/auth";
import { createApiKeySchema } from "@/lib/validators";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET, POST");

export async function GET() {
  try {
    const user = await requireSessionUser();
    return NextResponse.json(
      { keys: await listApiKeys(user.id) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const payload = createApiKeySchema.parse(await readJson(request));
    return NextResponse.json(await createApiKey(user.id, user.oidcSessionVersion, payload), {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return jsonError(error);
  }
}
