export type InvitationStatus = "open" | "expired" | "exhausted" | "revoked" | "unavailable";
export type ClaimStatus = Exclude<InvitationStatus, "open"> | "pending" | "accepted" | "declined";

export interface ProfileInvitation {
  id: string;
  expiresAt: string;
  maxUses: number;
  uses: number;
  status: InvitationStatus;
}

export interface InvitationPreview {
  profileName: string;
  sharedBy: string;
  expiresAt: string;
  status: InvitationStatus | "accepted";
}

export interface RemoteClaim {
  id: string;
  profileName: string;
  sharedBy: string;
  bucket: string | null;
  status: ClaimStatus;
}

export interface IncomingProfileInvitation {
  id: string;
  profileName: string;
  sourceOrigin: string;
  status: ClaimStatus;
}

export interface OutgoingProfileRequest {
  id: string;
  recipientOrigin: string;
  recipientName: string;
  status: ClaimStatus;
}

export const invitationPath = "/profile-invite";
export const invitationTokenPattern = /^[A-Za-z0-9_-]{43}$/;
