<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Working on S3 Signer

- Route handlers in `app/` authenticate and parse HTTP input. Every application endpoint accepts only GET and/or POST, including authentication and public downloads. Use GET for reads and POST for mutations. Override Next.js’s automatic HEAD and OPTIONS handlers with the route’s 405 response. Shared server operations belong in `lib/`; preserve owner and profile scoping.
- Keep Pocket ID access checks, owner suspension, and session invalidation in the shared server code. Document revocation settings and operator commands in both operations guides.
- Compose dashboard controls from the Base UI components in `components/ui/`. Keep generation, history, profiles and API keys in their dashboard panels. Cache only public key metadata under the signed-in user’s query key. Check keyboard operation, narrow layouts and error states when changing interactions.
- Require S3 Signer sign-in for direct profile sharing and invitations. Direct sharing targets users on the same instance. Cross-instance invitations require authenticated peers and approval by the sharing profile's owner. Keep storage credentials on the source instance and profile management and API key scoping owner-only. Bind recipient-created links to the individual grant so re-sharing cannot restore revoked links.
- After every UI change, deliver the browser screenshots in a standalone HTML gallery linked from the final handoff. Show each affected page and changed interaction state using sample data. Include desktop and narrow-screen renders when the layout changes.
- Use pnpm and follow [the development guide](docs/development.md). Run `pnpm check` before shipping. Use generated credentials and isolated test storage.
- Keep the default English README and README.zh.md in sync, with a language selector in each. For every guide under `docs/` linked directly from a README, maintain English `.md` and Simplified Chinese `.zh.md` editions, link the matching language from each README, and include a language selector in both editions. Write other documents under `docs/` in English only. Update this file in the same change when commands, layout, release practices or standing preferences change. Keep task progress in commits.
- Keep adjacent changelog bullets on consecutive lines. Prepare bilingual Unreleased notes with user-facing changes. Keep the release links in both READMEs and the OCI metadata sourced from the versioned CHANGELOG entry. Follow the development guide for pnpm versioning. Publish a new production version when requested.
