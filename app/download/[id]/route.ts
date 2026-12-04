import { rejectImplicitMethods } from "@/lib/http-methods";
import { NextResponse } from "next/server";
import { HttpError } from "@/lib/api";
import { redeemLink } from "@/lib/link-management";

export const runtime = "nodejs";
export const { HEAD, OPTIONS } = rejectImplicitMethods("GET");

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    return NextResponse.redirect(await redeemLink(id), {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof HttpError) {
      return new NextResponse(error.message, { status: error.status });
    }

    console.error(error);
    return new NextResponse("Failed to generate download URL", { status: 500 });
  }
}
