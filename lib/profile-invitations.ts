import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/api";
import { mapProfile, query, withTransaction } from "@/lib/db";
import { getAppConfig } from "@/lib/env";
import {
  invitationPath, type ClaimStatus, type InvitationPreview, type InvitationStatus,
  type OutgoingProfileRequest, type ProfileInvitation, type RemoteClaim,
} from "@/lib/invitation-types";
import { requireActiveProfile } from "@/lib/link-profiles";
import { grantLocalProfile, type UsableProfile } from "@/lib/profile-shares";

interface InviteRow {
  id: string;
  profile_id: string;
  profile_name: string;
  owner_sub: string;
  shared_by: string;
  bucket: string;
  max_uses: number;
  uses: number;
  expires_at: Date;
  revoked_at: Date | null;
  disabled_at: Date | null;
  owner_status: string;
}

interface ClaimRow {
  claim_id: string;
  decision: "pending" | "accepted" | "declined";
  recipient_origin: string;
  recipient_name: string;
  recipient_key: string;
  claim_revoked_at: Date | null;
}

const invitationDetails = `SELECT i.*, p.name AS profile_name, p.owner_sub, p.bucket, p.disabled_at,
  a.status AS owner_status, COALESCE(a.display_name, p.owner_sub) AS shared_by`;
const invitationSource = `FROM profile_invitations i
  JOIN oss_profiles p ON p.id = i.profile_id
  JOIN oidc_user_access a ON a.issuer = i.issuer AND a.client_id = i.client_id AND a.owner_sub = p.owner_sub`;
const claimDetails = `c.id AS claim_id, c.decision, c.recipient_origin, c.recipient_name, c.recipient_key,
  c.revoked_at AS claim_revoked_at`;

function oidcScope() {
  const { oidcIssuer, oidcClientId } = getAppConfig();
  return [oidcIssuer, oidcClientId];
}

function inviteState(invite: InviteRow): InvitationStatus {
  if (invite.revoked_at) return "revoked";
  if (invite.expires_at.getTime() <= Date.now()) return "expired";
  if (invite.uses >= invite.max_uses) return "exhausted";
  if (invite.disabled_at || invite.owner_status !== "active") return "unavailable";
  return "open";
}

function claimState(row: InviteRow & ClaimRow): ClaimStatus {
  if (row.claim_revoked_at) return "revoked";
  if (row.decision === "declined") return "declined";
  if (row.decision === "accepted") {
    return row.disabled_at || row.owner_status !== "active" ? "unavailable" : "accepted";
  }
  const state = inviteState(row);
  return state === "open" ? "pending" : state;
}

function publicInvite(row: InviteRow): ProfileInvitation {
  return { id: row.id, expiresAt: row.expires_at.toISOString(), maxUses: row.max_uses, uses: row.uses, status: inviteState(row) };
}

function publicClaim(row: InviteRow & ClaimRow): RemoteClaim {
  const status = claimState(row);
  return {
    id: row.claim_id, profileName: row.profile_name, sharedBy: row.shared_by,
    bucket: status === "accepted" ? row.bucket : null, status,
  };
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function requireOpenInvite(invite: InviteRow) {
  switch (inviteState(invite)) {
    case "open": return;
    case "expired": throw new HttpError(410, "This invitation has expired");
    case "exhausted": throw new HttpError(409, "This invitation has no uses left");
    case "revoked": throw new HttpError(410, "This invitation was revoked");
    case "unavailable": throw new HttpError(404, "This profile is unavailable");
  }
}

async function lockInvitation(client: PoolClient, token: string) {
  const { rows: [invite] } = await client.query<InviteRow>(
    `${invitationDetails} ${invitationSource}
     WHERE i.token_hash = $1 AND i.issuer = $2 AND i.client_id = $3
     FOR UPDATE OF i FOR SHARE OF p, a`,
    [tokenHash(token), ...oidcScope()],
  );
  if (!invite) throw new HttpError(404, "Profile invitation not found");
  return invite;
}

async function consumeInvitation(client: PoolClient, id: string) {
  // The invitation is locked until the grant and its use count are both committed.
  const { rowCount } = await client.query(
    `UPDATE profile_invitations SET uses = uses + 1
     WHERE id = $1 AND uses < max_uses AND expires_at > clock_timestamp() AND revoked_at IS NULL`,
    [id],
  );
  if (!rowCount) throw new HttpError(410, "This invitation is no longer open");
}

export async function listProfileInvitations(ownerSub: string, profileId: string) {
  await requireActiveProfile(ownerSub, profileId);
  const params = [profileId, ...oidcScope()];
  const [invites, claims] = await Promise.all([
    query<InviteRow>(
      `${invitationDetails} ${invitationSource}
       WHERE i.profile_id = $1 AND i.issuer = $2 AND i.client_id = $3 ORDER BY i.created_at DESC`, params),
    query<InviteRow & ClaimRow>(
      `${invitationDetails}, ${claimDetails} ${invitationSource}
       JOIN profile_invite_claims c ON c.invite_id = i.id
       WHERE i.profile_id = $1 AND i.issuer = $2 AND i.client_id = $3 AND c.recipient_origin <> ''
       ORDER BY c.created_at DESC`, params),
  ]);
  return {
    invitations: invites.rows.map(publicInvite),
    requests: claims.rows.map((row): OutgoingProfileRequest => ({
      id: row.claim_id, recipientName: row.recipient_name, recipientOrigin: row.recipient_origin, status: claimState(row),
    })),
  };
}

export async function createProfileInvitation(ownerSub: string, profileId: string, expiresInSeconds: number, maxUses: number) {
  const token = randomBytes(32).toString("base64url");
  const url = new URL(invitationPath, getAppConfig().publicAppUrl);
  url.hash = token;
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000);
  const { rows: [created] } = await query<{ id: string }>(
    `INSERT INTO profile_invitations (id, profile_id, issuer, client_id, token_hash, max_uses, expires_at)
     SELECT $5, p.id, a.issuer, a.client_id, $6, $7, $8 FROM oss_profiles p
     JOIN oidc_user_access a ON a.issuer = $3 AND a.client_id = $4 AND a.owner_sub = p.owner_sub
     WHERE p.id = $1 AND p.owner_sub = $2 AND p.disabled_at IS NULL AND a.status = 'active'
     FOR SHARE OF p, a RETURNING id`,
    [profileId, ownerSub, ...oidcScope(), randomUUID(), tokenHash(token), maxUses, expiresAt],
  );
  if (!created) throw new HttpError(404, "OSS profile not found");
  return { invitation: { id: created.id, expiresAt: expiresAt.toISOString(), maxUses, uses: 0, status: "open" as const }, url: url.href };
}

export async function revokeProfileInvitation(ownerSub: string, profileId: string, inviteId: string) {
  const result = await query(
    `UPDATE profile_invitations i SET revoked_at = COALESCE(i.revoked_at, now()) FROM oss_profiles p
     WHERE i.id = $1 AND i.profile_id = $2 AND i.issuer = $3 AND i.client_id = $4
       AND p.id = i.profile_id AND p.owner_sub = $5`,
    [inviteId, profileId, ...oidcScope(), ownerSub],
  );
  if (!result.rowCount) throw new HttpError(404, "Profile invitation not found");
}

export async function previewLocalInvitation(userSub: string, token: string): Promise<InvitationPreview> {
  const { rows: [invite] } = await query<InviteRow & { local_share_id: string | null; local_revoked_at: Date | null }>(
    `${invitationDetails}, c.local_share_id, s.revoked_at AS local_revoked_at ${invitationSource}
     LEFT JOIN profile_invite_claims c ON c.invite_id = i.id AND c.recipient_origin = '' AND c.recipient_key = $4
     LEFT JOIN oss_profile_shares s ON s.id = c.local_share_id
     WHERE i.token_hash = $1 AND i.issuer = $2 AND i.client_id = $3`,
    [tokenHash(token), ...oidcScope(), userSub],
  );
  if (!invite) throw new HttpError(404, "Profile invitation not found");
  let status: InvitationPreview["status"] = inviteState(invite);
  if (invite.local_share_id) {
    status = invite.local_revoked_at ? "revoked" : "accepted";
  }
  if (invite.owner_sub === userSub || invite.disabled_at || invite.owner_status !== "active") status = "unavailable";
  return { profileName: invite.profile_name, sharedBy: invite.shared_by, expiresAt: invite.expires_at.toISOString(), status };
}

export async function acceptLocalInvitation(userSub: string, token: string) {
  await withTransaction(async (client) => {
    const invite = await lockInvitation(client, token);
    if (invite.disabled_at || invite.owner_status !== "active") throw new HttpError(404, "This profile is unavailable");
    const { rows: [existing] } = await client.query<{ revoked_at: Date | null }>(
      `SELECT s.revoked_at FROM profile_invite_claims c JOIN oss_profile_shares s ON s.id = c.local_share_id
       WHERE c.invite_id = $1 AND c.recipient_origin = '' AND c.recipient_key = $2 FOR SHARE OF s`,
      [invite.id, userSub],
    );
    if (existing) {
      if (existing.revoked_at) throw new HttpError(410, "Your access through this invitation was revoked");
      return;
    }
    requireOpenInvite(invite);
    const share = await grantLocalProfile(client, invite.owner_sub, invite.profile_id, userSub);
    await client.query(
      `INSERT INTO profile_invite_claims (id, invite_id, recipient_origin, recipient_key, recipient_name, decision, local_share_id)
       VALUES ($1, $2, '', $3, '', 'accepted', $4)`,
      [randomUUID(), invite.id, userSub, share.id],
    );
    if (share.created) await consumeInvitation(client, invite.id);
  });
  return { status: "accepted" as const };
}

export async function requestRemoteInvitation(origin: string, account: string, name: string, token: string) {
  return withTransaction(async (client) => {
    const invite = await lockInvitation(client, token);
    const { rows: [existing] } = await client.query<ClaimRow>(
      `SELECT ${claimDetails} FROM profile_invite_claims c
       WHERE c.invite_id = $1 AND c.recipient_origin = $2 AND c.recipient_key = $3`,
      [invite.id, origin, account],
    );
    if (existing) return publicClaim({ ...invite, ...existing });
    requireOpenInvite(invite);
    const id = randomUUID();
    await client.query(
      `INSERT INTO profile_invite_claims (id, invite_id, recipient_origin, recipient_key, recipient_name, decision)
       VALUES ($1, $2, $3, $4, $5, 'pending')`,
      [id, invite.id, origin, account, name],
    );
    return { id, profileName: invite.profile_name, sharedBy: invite.shared_by, bucket: null, status: "pending" as const };
  });
}

export async function decideRemoteInvitation(ownerSub: string, profileId: string, claimId: string, action: "approve" | "decline" | "revoke") {
  await withTransaction(async (client) => {
    // Keep the lock order the same as invite acceptance before locking the claim.
    const { rows: [invite] } = await client.query<InviteRow>(
      `${invitationDetails} ${invitationSource}
       JOIN profile_invite_claims c ON c.invite_id = i.id
       WHERE c.id = $1 AND c.recipient_origin <> '' AND i.profile_id = $2
         AND i.issuer = $3 AND i.client_id = $4 AND p.owner_sub = $5
       FOR UPDATE OF i FOR SHARE OF p, a`,
      [claimId, profileId, ...oidcScope(), ownerSub],
    );
    if (!invite) throw new HttpError(404, "Profile invitation request not found");
    const { rows: [claim] } = await client.query<ClaimRow>(
      `SELECT ${claimDetails} FROM profile_invite_claims c WHERE c.id = $1 FOR UPDATE`, [claimId]);
    if (action === "revoke") {
      if (claim.decision !== "accepted") throw new HttpError(409, "This request has no active grant");
      await client.query("UPDATE profile_invite_claims SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1", [claimId]);
      return;
    }
    const decision = action === "approve" ? "accepted" : "declined";
    if (claim.decision === decision && !claim.claim_revoked_at) return;
    if (claim.decision !== "pending") throw new HttpError(409, "This invitation request was already decided");
    if (decision === "accepted") {
      requireOpenInvite(invite);
      await consumeInvitation(client, invite.id);
    }
    await client.query("UPDATE profile_invite_claims SET decision = $2 WHERE id = $1", [claimId, decision]);
  });
}

export async function readRemoteInvitation(origin: string, account: string, claimId: string) {
  const { rows: [row] } = await query<InviteRow & ClaimRow>(
    `${invitationDetails}, ${claimDetails} ${invitationSource}
     JOIN profile_invite_claims c ON c.invite_id = i.id
     WHERE c.id = $1 AND c.recipient_origin = $2 AND c.recipient_key = $3 AND i.issuer = $4 AND i.client_id = $5`,
    [claimId, origin, account, ...oidcScope()],
  );
  if (!row) throw new HttpError(404, "Profile invitation request not found");
  return { claim: publicClaim(row), granted: row.decision === "accepted" };
}

const activeRemoteGrant = `${invitationSource} JOIN profile_invite_claims c ON c.invite_id = i.id
  WHERE c.id = $1 AND c.recipient_origin <> '' AND c.decision = 'accepted' AND c.revoked_at IS NULL
    AND p.disabled_at IS NULL AND a.status = 'active'`;

export async function requireRemoteProfile(origin: string, account: string, claimId: string): Promise<UsableProfile> {
  const { rows: [row] } = await query(
    `SELECT p.* ${activeRemoteGrant}
     AND c.recipient_origin = $2 AND c.recipient_key = $3 AND i.issuer = $4 AND i.client_id = $5`,
    [claimId, origin, account, ...oidcScope()],
  );
  if (!row) throw new HttpError(404, "This shared profile is unavailable");
  return { ...mapProfile(row), share: { id: claimId, recipientSub: account, remote: true } };
}

export async function lockRemoteProfileGrant(client: PoolClient, claimId: string) {
  const result = await client.query(
    `SELECT c.id ${activeRemoteGrant} AND i.issuer = $2 AND i.client_id = $3 FOR SHARE OF c, p, a`,
    [claimId, ...oidcScope()],
  );
  if (!result.rowCount) throw new HttpError(404, "This shared profile is unavailable");
}
