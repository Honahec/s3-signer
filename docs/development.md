# Development

Use Node 24 and the pnpm version in package.json. From the repository root run:

```sh
npm install --global "$(node -p 'require("./package.json").packageManager')"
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

## Version and publish

Write English and Chinese release notes under Unreleased in [CHANGELOG.md](../CHANGELOG.md) and commit them. Describe migration steps for a breaking change. From a clean, synchronized main branch run `pnpm version patch`, `minor` or `major`. Inspect the resulting version commit and tag, then push them together using `git push --atomic origin main vX.Y.Z`.

The tag workflow verifies the version, checks main ancestry, runs application checks and scans the image. Its GitHub Release records the image digest and the corresponding changelog entry. Re-run a failed workflow at the same tag.
