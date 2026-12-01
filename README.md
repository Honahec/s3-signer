# S3 Signer

S3 Signer is a small web service for creating short download links backed by
S3-compatible object storage. Users sign in with PocketID/OIDC, save encrypted
OSS profiles, browse objects, and create public links that redirect to fresh
short-lived presigned URLs.

## BREAK UPDATE: v2.0.0

Since `docker-compose.yml` now read `DATABASE_URL` from environment, if you want to update, please according to:

```bash
docker compose exec postgres psql -U s3_signer -d s3_signer -c "ALTER USER s3_signer WITH PASSWORD 'your-new-password';"
docker compose pull app
docker compose up -d app
```

## Features

- PocketID/OIDC login with admin group access control.
- Encrypted storage credentials for S3-compatible services such as Aliyun OSS.
- Object browser with keyword search.
- Link creation, link history, soft delete, and cleanup support.
- ZIP batch downloads that generate a temporary archive object and expose it
  through the same signed download flow.
- Public download endpoint that generates a new presigned URL for each request.
- Docker deployment with PostgreSQL persistence.

## Quick Start

Create a `.env` file:

```bash
cp .env.example .env
```

Fill the required values:

```env
AUTH_SECRET=
OIDC_CLIENT_ID=
OIDC_CLIENT_SECRET=
OIDC_ADMIN_GROUPS=admins
APP_ENCRYPTION_KEY=
```

For Docker Compose, the bundled PostgreSQL service defaults to:

```env
PORT=3000
DATABASE_URL=postgres://s3_signer:s3_signer@postgres:5432/s3_signer
```

For local UI/API development without PocketID login, enable the dev-only auth
bypass:

```env
LOCAL_DEV_AUTH_BYPASS=true
```

This bypass only works when `AUTH_URL`, `NEXTAUTH_URL`, or `PUBLIC_APP_URL`
points at localhost or `127.0.0.1`, and it is disabled during `next build`.

To inspect server-side failures, set:

```env
MODE=debug
```

`production` is the default. In debug mode, API errors include limited
diagnostic details and `/api/archives` logs the failing stage.

Generate secrets with:

```bash
openssl rand -base64 32
```

Use one generated value for `AUTH_SECRET`, and another generated value for
`APP_ENCRYPTION_KEY`.

Start the service:

```bash
docker compose pull
docker compose up -d
```

By default Docker Compose uses the latest published image:

```text
ghcr.io/honahec/s3-signer:latest
```

To pin a specific image version, set `IMAGE_TAG` in `.env`:

```env
IMAGE_TAG=1.2.3
```

## Upgrading

For a normal image update:

```bash
docker compose pull app
docker compose up -d app
```

## OIDC

Register this callback URL in your OIDC provider:

```text
https://{PUBLIC_APP_URL}/api/auth/callback/pocketid
```

## API Keys and Automation

Open **API Key** in the signed-in dashboard to create, copy, or revoke a key.
You can bind it to one OSS profile or set an expiration. Save the `s3s_…` token
when you create it; the dashboard only shows its prefix after that.

Key management uses the web OIDC session. `GET /api/api-keys` lists non-revoked
keys, `POST /api/api-keys` takes `name` and optional `profileId` and
`expiresInSeconds`, and `POST /api/api-keys/:id/revoke` revokes a key immediately.

The dashboard updates a profile with `POST /api/oss-profiles/:id`, disables it
with `POST /api/oss-profiles/:id/disable`, and deletes a link with
`POST /api/links/:id/delete`. Send `Content-Type: application/json` for
these session-authenticated actions and for key revocation, including empty requests.

Send `Authorization: Bearer <token>` on the app domain for these endpoints:

| Endpoint | Behavior |
| --- | --- |
| `POST /api/v1/links` | Create a link for one `objectKey`. |
| `POST /api/v1/archives` | Stream 1–1000 `objectKeys` into a ZIP. `archiveLayout` defaults to `preserve`; use `flat` to omit directories. An explicit `downloadFilename` must end in `.zip`. |
| `GET /api/v1/links/:id` | Return `{ link }`, including expiration and `downloadsServed`. |
| `POST /api/v1/links/:id/delete` | Destroy the link and synchronously remove its temporary ZIP, if any. |

Both creation endpoints return `201 { url, link }`. `validForSeconds` defaults
to `86400`; send `null` for a permanent link. `maxDownloads` and
`downloadFilename` are optional.

For a bound key, omit `profile` to use the bound profile; a different UUID or
name returns `403`. An unbound key uses the owner's active default when `profile`
is omitted. Otherwise pass an active profile's UUID or exact name. Ambiguous
names return `409`; use a UUID instead. Missing or disabled profiles return
`404`. Link status and deletion are limited to the key owner's links and, for
bound keys, to the bound profile; links outside that scope return `404`.

```bash
curl -fsS https://gurl.honahec.cc/api/v1/links \
  -H "Authorization: Bearer $S3_SIGNER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"profile":"aliyun-hz","objectKey":"releases/v1.0.0.zip","maxDownloads":10}'
```

## OSS RAM Permissions

Grant the saved OSS access key only the bucket/object permissions needed by the
app. The current flows require:

```text
oss:ListObjects
oss:GetBucketInfo
oss:GetObject
oss:PutObject
oss:DeleteObject
oss:AbortMultipartUpload
```

`oss:GetBucketInfo` is used by the profile test action. `oss:PutObject` covers
creating and uploading the generated ZIP with multipart upload, while
`oss:AbortMultipartUpload` is used to clean up an unfinished multipart upload
after a failure. `oss:DeleteObject` is used when deleting expired or manually
removed generated ZIP objects.

## Reverse Proxy

Run one app container and put two domains in front of it:

- `{PUBLIC_APP_URL}` proxies the whole app.
- `{PUBLIC_DOWNLOAD_BASE_URL}/*` proxies to `/download/*` on the same app.

The app listens on port `3000` inside Docker Compose.
