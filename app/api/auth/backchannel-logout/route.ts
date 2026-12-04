import { HttpError, jsonError } from "@/lib/api";
import { getAppConfig } from "@/lib/env";
import { rejectImplicitMethods } from "@/lib/http-methods";
import { receiveOidcLogout } from "@/lib/oidc-user-access";
import { verifyPocketIdLogout } from "@/lib/pocket-id-access";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("POST");

export async function POST(request: Request) {
  try {
    const config = getAppConfig();
    if (!config.pocketIdApiKey) throw new HttpError(503, "Pocket ID access verification is disabled");
    const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (mediaType !== "application/x-www-form-urlencoded") {
      throw new HttpError(415, "Expected application/x-www-form-urlencoded");
    }
    if (Number(request.headers.get("content-length")) > 8192) {
      throw new HttpError(413, "Logout request is too large");
    }
    const body = await request.text();
    if (body.length > 8192) throw new HttpError(413, "Logout request is too large");
    const [token, ...extra] = new URLSearchParams(body).getAll("logout_token");
    if (!token || extra.length) throw new HttpError(400, "Expected one logout token");
    const logout = await verifyPocketIdLogout(token, config);
    if (!(await receiveOidcLogout(config, logout))) {
      throw new HttpError(503, "Pocket ID authorization could not be checked");
    }
    return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
