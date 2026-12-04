import { buildDownloadUrl } from "@/lib/env";
import type {
  DownloadLink,
  LinkResponse,
  OssProfile,
  PublicOssProfile,
  SharedOssProfile,
} from "@/lib/types";

export function publicProfile(profile: OssProfile): PublicOssProfile {
  return { ...profileMetadata(profile), accessKeyId: profile.accessKeyId };
}

export function publicSharedProfile(profile: OssProfile, sharedBy: string): SharedOssProfile {
  return { ...profileMetadata(profile), isDefault: false, sharedBy };
}

function profileMetadata(profile: OssProfile) {
  return {
    id: profile.id,
    name: profile.name,
    endpoint: profile.endpoint,
    region: profile.region,
    bucket: profile.bucket,
    forcePathStyle: profile.forcePathStyle,
    isDefault: profile.isDefault,
    disabledAt: profile.disabledAt,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export function publicLink(
  link: DownloadLink,
  profileDisabledAt?: string | null,
  shareRevokedAt?: string | null,
): LinkResponse {
  const isExpired =
    (link.validUntil !== null &&
      new Date(link.validUntil).getTime() <= Date.now()) ||
    (!!link.maxDownloads && link.downloadsServed >= link.maxDownloads);

  return {
    id: link.id,
    profileId: link.ossProfileId,
    profileName: link.profileSnapshot.name,
    bucket: link.profileSnapshot.bucket,
    objectKey: link.objectKey,
    sourceObjectKeys: link.sourceObjectKeys,
    isArchive: link.archiveObjectKey !== null,
    validUntil: link.validUntil,
    maxDownloads: link.maxDownloads,
    downloadsServed: link.downloadsServed,
    downloadFilename: link.downloadFilename,
    createdAt: link.createdAt,
    deletedAt: link.deletedAt,
    isExpired,
    isDisabled: !!profileDisabledAt,
    ...(shareRevokedAt ? { isShareRevoked: true } : {}),
    downloadUrl: buildDownloadUrl(link.id),
  };
}
