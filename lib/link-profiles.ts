import "server-only";

import { z } from "zod";
import { HttpError } from "@/lib/api";
import type { ApiKeyScope } from "@/lib/api-keys";
import { mapProfile, query } from "@/lib/db";

export async function requireActiveProfile(ownerSub: string, id: string) {
  const { rows: [profile] } = await query(
    "SELECT * FROM oss_profiles WHERE owner_sub = $1 AND id = $2 AND disabled_at IS NULL",
    [ownerSub, id]
  );
  if (!profile) {
    throw new HttpError(404, "OSS profile not found");
  }
  return mapProfile(profile);
}

export async function resolveLinkProfile(
  { ownerSub, profileId }: ApiKeyScope,
  selector?: string
) {
  const id = z.uuid().safeParse(selector).data?.toLowerCase();
  if (profileId) {
    if (id && id !== profileId) {
      throw new HttpError(403, "API key is restricted to a different OSS profile");
    }
    if (selector === undefined || id) {
      return requireActiveProfile(ownerSub, profileId);
    }

    const { rows: [profile] } = await query(
      "SELECT * FROM oss_profiles WHERE owner_sub = $1 AND id = $2",
      [ownerSub, profileId]
    );
    if (profile && profile.name !== selector) {
      throw new HttpError(403, "API key is restricted to a different OSS profile");
    }
    if (!profile || profile.disabled_at) {
      throw new HttpError(404, "OSS profile not found");
    }
    return mapProfile(profile);
  }

  if (id) {
    return requireActiveProfile(ownerSub, id);
  }

  const { rows } = await (selector === undefined
    ? query(
        "SELECT * FROM oss_profiles WHERE owner_sub = $1 AND is_default AND disabled_at IS NULL",
        [ownerSub]
      )
    : query(
        "SELECT * FROM oss_profiles WHERE owner_sub = $1 AND name = $2 AND disabled_at IS NULL LIMIT 2",
        [ownerSub, selector]
      ));
  if (rows.length > 1) {
    throw new HttpError(409, "Multiple OSS profiles share this name; use the profile UUID");
  }
  if (rows.length === 0) {
    throw new HttpError(404, selector === undefined ? "No default OSS profile" : "OSS profile not found");
  }
  return mapProfile(rows[0]);
}
