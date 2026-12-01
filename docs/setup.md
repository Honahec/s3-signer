# Deploy S3 Signer

**English** | [中文](setup.zh.md)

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

## OIDC

Register this callback URL in your OIDC provider:

```text
{PUBLIC_APP_URL}/api/auth/callback/pocketid
```

## Reverse Proxy

Run one app container and put two domains in front of it:

- `{PUBLIC_APP_URL}` proxies the whole app.
- `{PUBLIC_DOWNLOAD_BASE_URL}/*` proxies to `/download/*` on the same app.

The app listens on port `3000` inside Docker Compose.
