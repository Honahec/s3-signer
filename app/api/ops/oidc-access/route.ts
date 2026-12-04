import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { HttpError, jsonError, readJson, requireJsonContentType } from "@/lib/api";
import { getAppConfig } from "@/lib/env";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { setOidcUserSuspended } from "@/lib/oidc-user-access";
import { oidcSubject } from "@/lib/pocket-id-access";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

const actionSchema = z.strictObject({ sub: oidcSubject, action: z.enum(["suspend", "resume"]) });

function digest(token: string) {
  return createHash("sha256").update(token).digest();
}

export async function POST(request: Request) {
  try {
    const token = getAppConfig().oidcAccessAdminToken;
    if (!token) throw new HttpError(404, "Not found");
    const supplied = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!supplied || !timingSafeEqual(digest(token), digest(supplied))) {
      throw new HttpError(401, "Unauthorized");
    }
    requireJsonContentType(request);
    const { sub, action } = actionSchema.parse(await readJson(request));
    const revokedKeys = await setOidcUserSuspended(sub, action === "suspend");
    return Response.json({ revokedKeys }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
