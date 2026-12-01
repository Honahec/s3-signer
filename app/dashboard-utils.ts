import type { PublicApiKey, PublicOssProfile } from "@/lib/types";

export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = response.statusText;
    try {
      const payload = (await response.json()) as { message?: string };
      message = payload.message ?? message;
    } catch {
      // Keep the HTTP status text.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}

export function formatDate(value: string | null, fallback = "Permanent") {
  if (value === null) {
    return fallback;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export type ApiKeyStatusKind = "active" | "expired" | "profile-disabled";

export function apiKeyStatus(
  key: Pick<PublicApiKey, "profileId" | "profileDisabledAt" | "expiresAt">,
  now = Date.now(),
): ApiKeyStatusKind {
  if (key.profileId !== null && key.profileDisabledAt !== null) {
    return "profile-disabled";
  }
  if (key.expiresAt !== null && new Date(key.expiresAt).getTime() <= now) {
    return "expired";
  }
  return "active";
}

export function apiKeyProfileLabel(
  key: Pick<PublicApiKey, "profileId" | "profileName">,
  profiles: readonly Pick<PublicOssProfile, "id" | "name">[],
) {
  if (key.profileId === null) {
    return "Any enabled profile";
  }

  return (
    profiles.find((profile) => profile.id === key.profileId)?.name ??
    key.profileName ??
    key.profileId
  );
}
