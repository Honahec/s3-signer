import { z } from "zod";
import { DEFAULT_API_KEY_EXPIRATION_SECONDS } from "@/lib/api-key-policy";
import { ARCHIVE_LAYOUTS } from "@/lib/archive-layout";

const urlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => new URL(value).protocol === "https:", {
    message: "endpoint must be an HTTPS URL",
  });

export const createProfileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  endpoint: urlSchema,
  region: z.string().trim().min(1).max(80),
  bucket: z.string().trim().min(1).max(255),
  accessKeyId: z.string().trim().min(1).max(255),
  secretAccessKey: z.string().min(1).max(4096),
  sessionToken: z.string().max(8192).optional().nullable(),
  forcePathStyle: z.boolean().default(false),
  isDefault: z.boolean().default(false),
});

export const updateProfileSchema = createProfileSchema
  .omit({ secretAccessKey: true, isDefault: true })
  .extend({
    secretAccessKey: z.string().max(4096).optional(),
    sessionToken: z.string().max(8192).optional().nullable(),
  })
  .partial();

export const createLinkSchema = z.object({
  profileId: z.string().uuid(),
  objectKey: z.string().trim().min(1).max(2048),
  validForSeconds: z
    .number()
    .int()
    .min(60)
    .max(60 * 60 * 24 * 365)
    .nullable(),
  maxDownloads: z.number().int().min(1).max(1_000_000).optional().nullable(),
  downloadFilename: z.string().trim().max(255).optional().nullable(),
});

export const createArchiveSchema = z.object({
  profileId: z.string().uuid(),
  objectKeys: z.array(z.string().trim().min(1).max(2048)).min(1).max(1000),
  archiveLayout: z
    .enum([ARCHIVE_LAYOUTS.preserve, ARCHIVE_LAYOUTS.flat])
    .default(ARCHIVE_LAYOUTS.preserve),
  validForSeconds: z
    .number()
    .int()
    .min(60)
    .max(60 * 60 * 24 * 365)
    .nullable(),
  maxDownloads: z.number().int().min(1).max(1_000_000).optional().nullable(),
  downloadFilename: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/\.zip$/i, "download filename must end with .zip")
    .optional(),
});

const v1LinkOptions = {
  profile: z.string().trim().min(1).max(80).optional(),
  validForSeconds: createLinkSchema.shape.validForSeconds.default(86400),
};

export const createV1LinkSchema = createLinkSchema
  .omit({ profileId: true })
  .extend(v1LinkOptions)
  .strict();

export const createV1ArchiveSchema = createArchiveSchema
  .omit({ profileId: true })
  .extend(v1LinkOptions)
  .strict();

export const createApiKeySchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  profileId: z.uuid().optional(),
  expiresInSeconds: z.number().int().positive().default(DEFAULT_API_KEY_EXPIRATION_SECONDS),
});

export const listObjectsSchema = z.object({
  profileId: z.string().refine((id) => z.uuid().safeParse(id.startsWith("remote-") ? id.slice(7) : id).success),
  query: z.string().trim().max(1024).optional().default(""),
  continuationToken: z.string().max(4096).optional(),
});

export const createDashboardLinkSchema = createLinkSchema.extend({ profileId: listObjectsSchema.shape.profileId });
export const createDashboardArchiveSchema = createArchiveSchema.extend({ profileId: listObjectsSchema.shape.profileId });
