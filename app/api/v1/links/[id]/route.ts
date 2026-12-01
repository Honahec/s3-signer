import { GET as getLink, DELETE as deleteLink } from "@/app/api/links/[id]/route";
import { z } from "zod";
import { apiKeyError, requireApiKey } from "@/lib/api-keys";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const key = await requireApiKey(request);
    z.uuid().parse((await context.params).id);
    const response = await getLink(request, { params: context.params, apiKey: key });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiKeyError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const key = await requireApiKey(request);
    z.uuid().parse((await context.params).id);
    const response = await deleteLink(request, { params: context.params, apiKey: key });
    if (!response.ok) response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiKeyError(error);
  }
}
