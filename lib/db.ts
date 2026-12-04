import "server-only";

import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { getAppConfig } from "@/lib/env";
import type { DownloadLink, OssProfile, ProfileSnapshot } from "@/lib/types";

let pool: Pool | undefined;
let schemaReady: Promise<void> | undefined;

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: getAppConfig().databaseUrl,
      max: 10,
    });
  }

  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = []
) {
  await ensureDatabase();
  return getPool().query<T>(text, values);
}

export async function withClient<T>(
  fn: (client: PoolClient) => Promise<T>
) {
  await ensureDatabase();
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
) {
  return withClient(async (client) => {
    await client.query("BEGIN");
    try {
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  });
}

export async function ensureDatabase() {
  if (!schemaReady) {
    schemaReady = migrate().catch((error) => {
      schemaReady = undefined;
      throw error;
    });
  }

  return schemaReady;
}

async function migrate() {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('s3-signer schema', 0))");
    await migrateSchema(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function migrateSchema(db: PoolClient) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS oss_profiles (
      id uuid PRIMARY KEY,
      owner_sub text NOT NULL,
      name text NOT NULL,
      endpoint text NOT NULL,
      region text NOT NULL,
      bucket text NOT NULL,
      access_key_id text NOT NULL,
      encrypted_secret_access_key text NOT NULL,
      encrypted_session_token text,
      force_path_style boolean NOT NULL DEFAULT false,
      is_default boolean NOT NULL DEFAULT false,
      disabled_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id uuid PRIMARY KEY,
      owner_sub text NOT NULL,
      name text NOT NULL,
      key_prefix text NOT NULL,
      key_hash text NOT NULL UNIQUE,
      profile_id uuid REFERENCES oss_profiles(id),
      expires_at timestamptz,
      last_used_at timestamptz,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.query(
    "CREATE INDEX IF NOT EXISTS idx_api_keys_owner_active ON api_keys(owner_sub, created_at DESC) WHERE revoked_at IS NULL"
  );
  await db.query(`
    CREATE TABLE IF NOT EXISTS oidc_user_access (
      issuer text NOT NULL,
      client_id text NOT NULL,
      owner_sub text NOT NULL,
      session_version integer NOT NULL DEFAULT 0,
      status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'pending', 'revoked', 'suspended')),
      PRIMARY KEY (issuer, client_id, owner_sub)
    )
  `);
  await db.query("ALTER TABLE oidc_user_access ADD COLUMN IF NOT EXISTS display_name text");
  await db.query(`
    CREATE TABLE IF NOT EXISTS oss_profile_shares (
      id uuid PRIMARY KEY,
      profile_id uuid NOT NULL REFERENCES oss_profiles(id),
      issuer text NOT NULL,
      client_id text NOT NULL,
      recipient_sub text NOT NULL,
      revoked_at timestamptz,
      FOREIGN KEY (issuer, client_id, recipient_sub)
        REFERENCES oidc_user_access(issuer, client_id, owner_sub)
    )
  `);
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_oss_profile_shares_active
    ON oss_profile_shares (profile_id, issuer, client_id, recipient_sub)
    WHERE revoked_at IS NULL
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_oss_profile_shares_recipient
    ON oss_profile_shares (issuer, client_id, recipient_sub)
    WHERE revoked_at IS NULL
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS profile_invitations (
      id uuid PRIMARY KEY,
      profile_id uuid NOT NULL REFERENCES oss_profiles(id),
      issuer text NOT NULL,
      client_id text NOT NULL,
      token_hash text NOT NULL UNIQUE,
      max_uses integer NOT NULL CHECK (max_uses > 0),
      uses integer NOT NULL DEFAULT 0 CHECK (uses BETWEEN 0 AND max_uses),
      expires_at timestamptz NOT NULL,
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_profile_invitations_profile ON profile_invitations(profile_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS profile_invite_claims (
      id uuid PRIMARY KEY,
      invite_id uuid NOT NULL REFERENCES profile_invitations(id),
      recipient_origin text NOT NULL,
      recipient_key text NOT NULL,
      recipient_name text NOT NULL,
      decision text NOT NULL CHECK (decision IN ('pending', 'accepted', 'declined')),
      local_share_id uuid REFERENCES oss_profile_shares(id),
      revoked_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (invite_id, recipient_origin, recipient_key)
    );

    CREATE TABLE IF NOT EXISTS profile_invite_imports (
      id uuid PRIMARY KEY,
      issuer text NOT NULL,
      client_id text NOT NULL,
      owner_sub text NOT NULL,
      source_origin text NOT NULL,
      claim_id uuid NOT NULL,
      profile_name text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (issuer, client_id, owner_sub, source_origin, claim_id)
    );

    CREATE TABLE IF NOT EXISTS profile_peer_requests (
      origin text NOT NULL,
      id uuid NOT NULL,
      expires_at timestamptz NOT NULL,
      PRIMARY KEY (origin, id)
    );
    CREATE INDEX IF NOT EXISTS idx_profile_peer_requests_expires ON profile_peer_requests(expires_at);
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS oidc_logout_receipts (
      issuer text NOT NULL,
      client_id text NOT NULL,
      jti text NOT NULL,
      expires_at timestamptz NOT NULL,
      PRIMARY KEY (issuer, client_id, jti)
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS download_links (
      id uuid PRIMARY KEY,
      owner_sub text NOT NULL,
      oss_profile_id uuid NOT NULL REFERENCES oss_profiles(id),
      profile_snapshot jsonb NOT NULL,
      object_key text NOT NULL,
      source_object_keys jsonb,
      archive_object_key text,
      archive_deleted_at timestamptz,
      valid_until timestamptz,
      max_downloads integer,
      downloads_served integer NOT NULL DEFAULT 0,
      download_filename text,
      created_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    )
  `);
  await db.query(
    "CREATE INDEX IF NOT EXISTS idx_oss_profiles_owner ON oss_profiles(owner_sub)"
  );
  await db.query(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_oss_profiles_default ON oss_profiles(owner_sub) WHERE is_default = true AND disabled_at IS NULL"
  );
  await db.query(
    "CREATE INDEX IF NOT EXISTS idx_download_links_owner_created ON download_links(owner_sub, created_at DESC)"
  );
  await db.query(
    "CREATE INDEX IF NOT EXISTS idx_download_links_valid_until ON download_links(valid_until)"
  );
  await db.query(
    "ALTER TABLE download_links ALTER COLUMN valid_until DROP NOT NULL"
  );
  await db.query(
    "ALTER TABLE download_links ADD COLUMN IF NOT EXISTS source_object_keys jsonb"
  );
  await db.query(
    "ALTER TABLE download_links ADD COLUMN IF NOT EXISTS archive_object_key text"
  );
  await db.query(
    "ALTER TABLE download_links ADD COLUMN IF NOT EXISTS archive_deleted_at timestamptz"
  );
  await db.query(
    "ALTER TABLE download_links ADD COLUMN IF NOT EXISTS profile_share_id uuid REFERENCES oss_profile_shares(id)"
  );
  await db.query(`
    ALTER TABLE download_links ADD COLUMN IF NOT EXISTS profile_invite_claim_id uuid REFERENCES profile_invite_claims(id);
    CREATE INDEX IF NOT EXISTS idx_download_links_claim ON download_links(profile_invite_claim_id, created_at DESC)
      WHERE profile_invite_claim_id IS NOT NULL;
  `);
  await db.query(
    "CREATE INDEX IF NOT EXISTS idx_download_links_profile ON download_links(oss_profile_id)"
  );
}

export function mapProfile(row: QueryResultRow): OssProfile {
  return {
    id: row.id,
    ownerSub: row.owner_sub,
    name: row.name,
    endpoint: row.endpoint,
    region: row.region,
    bucket: row.bucket,
    accessKeyId: row.access_key_id,
    encryptedSecretAccessKey: row.encrypted_secret_access_key,
    encryptedSessionToken: row.encrypted_session_token,
    forcePathStyle: row.force_path_style,
    isDefault: row.is_default,
    disabledAt: row.disabled_at?.toISOString?.() ?? row.disabled_at ?? null,
    createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
  };
}

export function mapLink(row: QueryResultRow): DownloadLink {
  return {
    id: row.id,
    ownerSub: row.owner_sub,
    ossProfileId: row.oss_profile_id,
    profileSnapshot: row.profile_snapshot as ProfileSnapshot,
    objectKey: row.object_key,
    sourceObjectKeys: stringArrayOrNull(row.source_object_keys),
    archiveObjectKey: row.archive_object_key,
    archiveDeletedAt:
      row.archive_deleted_at?.toISOString?.() ?? row.archive_deleted_at ?? null,
    validUntil: row.valid_until?.toISOString?.() ?? row.valid_until ?? null,
    maxDownloads: row.max_downloads,
    downloadsServed: row.downloads_served,
    downloadFilename: row.download_filename,
    createdAt: row.created_at?.toISOString?.() ?? row.created_at,
    deletedAt: row.deleted_at?.toISOString?.() ?? row.deleted_at ?? null,
  };
}

function stringArrayOrNull(value: unknown) {
  if (!Array.isArray(value)) {
    return null;
  }

  return value.filter((item) => typeof item === "string");
}
