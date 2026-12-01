<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Working on S3 Signer

- Route handlers in `app/` authenticate and parse HTTP input. Use GET for reads and POST for mutations. Shared server operations belong in `lib/`; preserve owner and profile scoping.
- Compose dashboard controls from the Base UI components in `components/ui/`. Keep generation, history, profiles and API keys in their dashboard panels. Cache only public key metadata under the signed-in user’s query key. Check keyboard operation, narrow layouts and error states when changing interactions.
- Use pnpm and follow [the development guide](docs/development.md). Run `pnpm check` before shipping. Use generated credentials and isolated test storage.
- Keep setup, operations and API instructions in their respective guides under `docs/`. Update this file in the same change when commands, layout, release practices or standing preferences change. Keep task progress in commits.
- Prepare bilingual Unreleased notes with user-facing changes; follow the development guide for pnpm versioning. Publish a new production version when requested.
