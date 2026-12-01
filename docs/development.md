# Development

**English** | [中文](development.zh.md)

Use Node 24 (`nvm use` reads `.nvmrc`) and the pnpm version in package.json. From the repository root run:

```sh
npm install --global "$(node -p 'require("./package.json").packageManager')"
pnpm install --frozen-lockfile
pnpm check
```

`pnpm lint` uses ESLint with the Next.js Core Web Vitals, React Hooks and TypeScript rules. Repeat runs reuse a content-based cache under `node_modules/.cache/eslint/`. Remove that directory after upgrading lint plugins to force a full local scan. CI starts with a fresh lint cache.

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

The tag workflow verifies the version, checks main ancestry, runs application checks and scans the image. Its GitHub Release records the image digest and the corresponding changelog entry. To retry an existing tag using the current release workflow, run `gh workflow run publish-image.yml --ref main -f tag=vX.Y.Z`. The run refreshes the release notes from that tag’s changelog.
