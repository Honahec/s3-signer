# Development

Use Node 24 and the pnpm version in package.json. From the repository root run:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm check
```

For interactive development, configure PostgreSQL and the variables in [.env.example](../.env.example), then run `pnpm dev`.

For local UI/API development without PocketID login, enable the dev-only auth
bypass:

```env
LOCAL_DEV_AUTH_BYPASS=true
```

This bypass only works when `AUTH_URL`, `NEXTAUTH_URL`, or `PUBLIC_APP_URL`
points at localhost or `127.0.0.1`, and it is disabled during `next build`.

API key management requires an OIDC session. Use local test accounts, temporary buckets and generated keys for integration tests.
