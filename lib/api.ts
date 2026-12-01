import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { isDebugMode } from "@/lib/runtime-mode";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

// Session-authenticated mutations must not be submit-able by a cross-origin HTML form.
export function requireJsonContentType(request: Request) {
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw new HttpError(415, "Expected application/json");
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new HttpError(400, "Invalid JSON");
    }
    throw error;
  }
}

export function jsonError(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json(
      errorPayload(error.status, error.message, error),
      { status: error.status }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      { message: "Invalid request", issues: error.issues },
      { status: 400 }
    );
  }

  console.error(error);
  return NextResponse.json(
    errorPayload(500, "Internal server error", error),
    { status: 500 }
  );
}

function errorPayload(status: number, message: string, error: unknown) {
  if (!isDebugMode()) {
    return { message };
  }

  return {
    message,
    status,
    error:
      error instanceof Error
        ? {
            name: error.name,
            message: error.message,
            stack: error.stack,
          }
        : String(error),
  };
}
