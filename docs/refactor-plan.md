# S3 Signer refactor plan

The baseline was the published v2.2.0 release (`889b81a`). The team compared Homelab Console at `58418f0`, the two repositories’ GitHub security settings and the existing S3 Signer image release process. Each phase landed directly on main. The verification record below describes the results at the time.

## Practices to adopt

| Baseline | Decision |
| --- | --- |
| Homelab Console checked pull requests, main and tags, pinned Actions by commit SHA and granted write access to release jobs. S3 Signer only published on tags. | Reuse the application checks for pull requests and releases. Continue publishing Linux amd64 images to GHCR. |
| The reference project had weekly Dependabot updates, private vulnerability reporting, version hooks and a bilingual changelog. It also maintained Go, CUE, Starter migrations and installation branches. | Adopt the Node, Actions and container maintenance practices. Keep Compose image tags as the upgrade interface. |
| Git tags had reached v2.2.0 while package.json still declared 0.1.0. Docker used Node 24 with Corepack and the manifest omitted the package manager. | Align the manifest with the published application before enabling pnpm version commands. |

## Phase 1 · Toolchain, checks and contributor guidance

- Pin pnpm in package.json after verifying a clean install and image build. Align development, CI and Docker on Node 24. Review the build-script allowlist and the zero minimum release age in pnpm-workspace.yaml.
- Check pull requests and main using a frozen install, ESLint, Next route type generation, TypeScript, Vitest and a production build. Expose the same checks locally. Limit package-write permissions to publication.
- Preserve the installed Next.js documentation rule in AGENTS.md. Document directory responsibilities, runnable checks, GET/POST conventions and fixture data. Update instructions alongside changes to commands, layout, releases or standing preferences. Keep development guidance in its guide, release history in the changelog and progress in commits. Have CLAUDE.md refer to AGENTS.md.
- Verify clean checkouts and secret-free fork checks. Introduce a type error and a failing assertion in isolation to verify both fail the checks. Require the stable application check on main.

## Phase 2 · Dependabot and security

- Cover the root npm ecosystem and pnpm lockfile, GitHub Actions, Dockerfile and Compose images. Check file coverage. Schedule updates for Mondays at 09:00 Shanghai time, group routine patch and minor updates and review major versions individually. Enable GitHub security updates. [Dependabot options](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference)
- Secret scanning and push protection were already enabled. Check the dependency graph, alerts and private reporting, and enable automated security fixes. Document the reporting channel and redaction of storage credentials, bearer tokens and signed URLs in SECURITY.md.
- Pin Actions to full SHAs, review new high-severity dependencies on pull requests, enable JavaScript/TypeScript CodeQL and scan the final runtime image with Trivy before promoting it. Record existing alerts and give temporary exemptions a reason, owner and expiry. [Trivy Action](https://github.com/aquasecurity/trivy-action)
- Inspect the first update logs for all ecosystems. Check that failed scans block publication, read-only pull requests can run dependency review and results identify the commit or image digest.

## Phase 3 · pnpm versioning, changelog and GHCR

- Align package.json with 2.2.0 in a separate commit. Reconstruct the published changelog from v2.1.6 to v2.2.0, including API key endpoints and the POST replacements for PATCH and DELETE. Keep English and Chinese Unreleased notes with migration examples for breaking changes.
- Support `pnpm version patch|minor|major`. Validate pending notes, turn them into a versioned section and include them with the manifest in the version commit. Create the commit and tag on a clean, synchronized main and push both together. Publish the private application to GitHub Releases and GHCR.
- Validate SemVer, main ancestry, manifest version and changelog before publishing. Run application checks, publish the scanned image and include its digest and changelog section in the release. Make retries idempotent and protect the moving latest and minor tags.
- Rehearse a patch, missing release notes, a repeated release and an older tag retry in isolation. Check that failures preserve production tags and the previous v2.2.0 digest remains available. Leave production version selection to the maintainer.

## Phase 4 · Streaming ZIP and multipart uploads

| Existing implementation | Replacement | Behavior to verify |
| --- | --- | --- |
| Separate client creation and credential decryption in lib/s3.ts and lib/s3-archive.ts | Share the server-side S3 client factory across signing, listing, reading and deletion. | HTTPS endpoints, regions, path-style addressing, temporary credentials and snapshot locations with current credentials. |
| Buffer assembly, part tracking, completion and abort in lib/s3-multipart.ts | Use AWS SDK v3 Upload. Verify small single-request uploads, OSS permissions and checksums before choosing part size and concurrency. [AWS SDK Upload](https://github.com/aws/aws-sdk-js-v3/tree/main/lib/lib-storage) | Streaming, bounded memory, source errors and cleanup of incomplete uploads. |
| Handwritten ZIP32 headers, CRC and central directory in lib/zip.ts | Use yazl’s lazy streams, stored entries and ZIP64. Preserve path sanitization, collision handling and flat/preserve layouts. [yazl](https://github.com/thejoshwolfe/yazl) | Unicode names, empty files, directory layout, sequential source reads and extractable downloads. |

Measure time, peak memory and request counts for small, many-file and large archives before and after migration, using identical inputs. Land the uploader and ZIP writer separately for review and rollback.

Verify generation, download, extraction, download limits, bucket changes and all three cleanup paths with PostgreSQL 17 and a real S3-compatible service. Exercise an interrupted read, upload abort and database insertion failure. Check Aliyun OSS separately. Assert archive contents and storage state, and remove tests that only repeat the former uploader’s call sequence.

## Phase 5 · Dashboard structure and interactions

- The shadcn CLI identified Base UI, base-nova, Tailwind v4, Lucide and 23 local components. Reuse those components. Consult Carbon for interaction, copy, keyboard and focus behavior. Split the 1,036-line dashboard by generation, profiles, keys and history, preserving shared profile selection. Pilot TanStack Query in one panel and verify invalidation, concurrent requests and retries. Keep one-time tokens in dialog state and avoid automatically replaying create or revoke operations.
- Replace browser confirmation prompts for link deletion and profile disabling with AlertDialog. Focus Cancel initially, restore focus to the trigger or a meaningful successor after a row disappears, associate labels and errors with fields, distinguish loading from empty results and provide retry on failure. [Carbon modal accessibility](https://carbondesignsystem.com/building-blocks/core/components/modal/accessibility/#focus-handling) · [shadcn Alert Dialog](https://ui.shadcn.com/docs/components/base/alert-dialog)
- Replace the simulated ZIP percentage that advanced every 900 ms with indeterminate activity and actual success or failure. Check keyboard object selection, selected counts, narrow layouts, long names, light and dark themes, errors and empty states. [Carbon data tables](https://carbondesignsystem.com/building-blocks/core/components/data-table/guidelines/) · [shadcn Table](https://ui.shadcn.com/docs/components/base/table)
- Exercise creation, copying, revocation, replacement of an unavailable profile, object search, generation and cleanup in Playwright. Test desktop and narrow viewports, keyboard-only operation and cancellation. Run axe, inspect focus and accessible status announcements, and capture the affected screens.

## Upgrade and rollback rehearsal

Start the candidate with a v2.2.0 test database, encrypted configuration, an existing API key and an unexpired link. Verify the HTTP contract, expiration, download counts, archive snapshots and revocation. Record the old digest and pin it in Compose for rollback. Check backward readability of any future database migrations before reverting the image. OIDC group synchronization is tracked separately.

## Verification record

All five phases landed on main on 2026-12-02. Current contributor instructions and release history are maintained separately. [Development guide](development.md) · [Changelog](../CHANGELOG.md)

- **Toolchain and security.** Node 24 CI passed frozen installation, type checking, 56 tests and the production build. A deliberate type error and failing assertion in a temporary clone each produced a nonzero exit. GitHub had all four Dependabot ecosystems, alerts, security updates, private reporting and CodeQL enabled. The runtime image passed Trivy’s HIGH/CRITICAL check. Dependabot and CodeQL had zero open alerts at verification. Main required Application checks. [Application checks](https://github.com/Honahec/s3-signer/actions/runs/46709459014) · [Image scan](https://github.com/Honahec/s3-signer/actions/runs/46709459119) · [CodeQL](https://github.com/Honahec/s3-signer/actions/runs/46709456523)
- **Releases.** A temporary clone completed `pnpm version patch` and retained the original version when bilingual notes were missing. A local Docker registry verified publication, repeated runs, older tag retries and the digests of moving tags. The rehearsal used a local stand-in for the GitHub Release write. Production publication remained a separate operation.
- **Storage and data.** Pocket ID, PostgreSQL 17 and SeaweedFS over HTTPS exercised issuing a key, downloading a file, exhausting its count, extracting an archive, cleaning up through three entry points after a bucket change and revoking the key. A temporary database constraint forced insertion to fail, and the test compared objects before and after compensation. On Aliyun OSS, a random prefix isolated tests for empty files, Unicode names and 1 KiB and 9 MiB objects. Missing source data aborted the multipart upload. The prefix had no outstanding parts and all test objects were removed.
- **Dashboard.** Chromium exercised creation, copying, revocation, reselection of a disabled profile, search, generation and cleanup. Desktop and 375px viewports covered initial focus, cancellation, focus after deletion, long Unicode keys, error recovery, empty results and both themes. Five representative states passed automated axe checks for WCAG 2 A/AA and 2.1 AA. Keyboard testing and the browser accessibility tree covered assistive interaction.
- **Rollback.** The application from the v2.2.0 release image created the fixture data. Compose ran the candidate and then the digest-pinned v2.2.0 image against the same database. Both used the original API key and encrypted configuration to read the record, sign the URL and download the file. The count continued across versions.

### Local archive benchmark

Each value is the median of three runs per input on the same host and objects. A local HTTPS proxy counted storage requests during generation. Peak RSS was sampled from the application process every 5 ms and includes Node and Next.js. Each cell shows v2.2.0 followed by the candidate.

| Input | Time (ms) | Peak RSS (MiB) | Storage requests |
| --- | --- | --- | --- |
| 1 × 1 KiB | 32 → 39 | 142 → 171 | 4 → 2 |
| 100 × 1 KiB | 538 → 560 | 159 → 182 | 103 → 101 |
| 1 × 32 MiB | 1241 → 616 | 265 → 244 | 8 → 8 |
