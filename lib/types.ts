export interface OssProfile {
  id: string;
  ownerSub: string;
  name: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  encryptedSecretAccessKey: string;
  encryptedSessionToken: string | null;
  forcePathStyle: boolean;
  isDefault: boolean;
  disabledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOssProfile {
  id: string;
  name: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  forcePathStyle: boolean;
  isDefault: boolean;
  disabledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedOssProfile extends Omit<PublicOssProfile, "accessKeyId"> {
  sharedBy: string;
}

export interface RemoteOssProfile extends Pick<PublicOssProfile, "id" | "name" | "bucket" | "endpoint" | "isDefault"> {
  sharedBy: string;
  sourceOrigin: string;
}

export type DashboardOssProfile = PublicOssProfile | SharedOssProfile | RemoteOssProfile;

export interface ProfileShareAccount {
  id: string;
  name: string;
  shareId: string | null;
  canShare: boolean;
}

export interface PublicApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  profileId: string | null;
  profileName: string | null;
  profileDisabledAt: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ProfileSnapshot {
  name: string;
  endpoint: string;
  region: string;
  bucket: string;
  forcePathStyle: boolean;
}

export interface DownloadLink {
  id: string;
  ownerSub: string;
  ossProfileId: string;
  profileSnapshot: ProfileSnapshot;
  objectKey: string;
  sourceObjectKeys: readonly string[] | null;
  archiveObjectKey: string | null;
  archiveDeletedAt: string | null;
  validUntil: string | null;
  maxDownloads: number | null;
  downloadsServed: number;
  downloadFilename: string | null;
  createdAt: string;
  deletedAt: string | null;
}

export interface LinkResponse {
  id: string;
  profileId: string;
  profileName: string;
  bucket: string;
  objectKey: string;
  sourceObjectKeys: readonly string[] | null;
  isArchive: boolean;
  validUntil: string | null;
  maxDownloads: number | null;
  downloadsServed: number;
  downloadFilename: string | null;
  createdAt: string;
  deletedAt: string | null;
  isExpired: boolean;
  isDisabled: boolean;
  isShareRevoked?: boolean;
  downloadUrl: string;
}

export interface ObjectInfo {
  key: string;
  lastModified: string | null;
  size: number;
  storageClass: string | null;
}
