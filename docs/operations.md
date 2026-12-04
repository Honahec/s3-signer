# Operate S3 Signer

**English** | [中文](operations.zh.md)

## Upgrading

For a normal image update:

```bash
docker compose pull app
docker compose up -d app
```

## Upgrade from v1 to v2

Since `docker-compose.yml` now read `DATABASE_URL` from environment, if you want to update, please according to:

```bash
docker compose exec postgres psql -U s3_signer -d s3_signer -c "ALTER USER s3_signer WITH PASSWORD 'your-new-password';"
docker compose pull app
docker compose up -d app
```

## Revoke access

Use Pocket ID v2.17 or later. Restrict the S3 Signer client in Pocket ID to
the same groups listed in `OIDC_ADMIN_GROUPS` and set its **Back-Channel
Logout URL** to `{PUBLIC_APP_URL}/api/auth/backchannel-logout`. The URL must
be reachable from Pocket ID. [Pocket ID release notes](https://github.com/pocket-id/pocket-id/releases/tag/v2.17.0)

Set `POCKET_ID_API_KEY` to a Pocket ID API key scoped to `users:read` and
`oidc-clients:read`, then redeploy S3 Signer. The app verifies each signed
notification and ends the affected user's web sessions. It checks the
user's current client authorization and group membership before revoking
all of that user's keys. Losing the last eligible group or revoking consent
triggers this check. Public downloads can be stopped by deleting their
links, disabling the relevant profile, or revoking the profile share that was used to create them.
When a profile owner loses app access, recipients can use that profile again once the owner's app access is restored.

S3 Signer checks access at startup and after each
`OIDC_ACCESS_RECHECK_SECONDS` interval (300 by default). A failed Pocket ID
lookup is logged and retried. If a signed logout arrives before the lookup
recovers, the affected user's keys are blocked while the check is pending.
A user whose access has been restored signs in again and creates new keys.

### Suspend or resume a user locally

Set `OIDC_ACCESS_ADMIN_TOKEN` to an independent operator secret generated
with `openssl rand -hex 32`. Use the affected user's OIDC `sub` in the
request. A suspension ends the user's web sessions and revokes their keys
in the same transaction. The response includes the count in `revokedKeys`.

```bash
curl -fsS "$PUBLIC_APP_URL/api/ops/oidc-access" \
  -H "Authorization: Bearer $OIDC_ACCESS_ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"sub":"<oidc-sub>","action":"suspend"}'
```

Send `"action":"resume"` to clear the local suspension. The user must
complete a fresh authorized sign-in. Revoke any public links separately
when the access change also covers existing downloads.

## Pair instances for profile sharing

Set `PUBLIC_APP_URL` to each instance's HTTPS dashboard origin. Generate a key for each pair with `openssl rand -hex 32`. On each instance, set `PROFILE_SHARE_PEERS` to a JSON object that maps the other instance's origin to the same key. Origins include any explicit port and omit the trailing slash. For example, on `https://signer-a.example` use:

```dotenv
PROFILE_SHARE_PEERS='{"https://signer-b.example":"<64-hex-key>"}'
```

On `https://signer-b.example`, use `https://signer-a.example` as the key in the JSON object and the same generated secret as its value. Keep this setting in server configuration. Apply the change with `docker compose up -d app` on both instances. Each instance can use its own Pocket ID and PostgreSQL database. The receiving instance connects to the sharing instance's HTTPS app endpoint using its trusted TLS certificate. The sharing owner approves each cross-instance request in the dashboard.

To rotate the peer key, configure a fresh key on both sides and recreate the app containers. To end an approved grant and its short links, use **Invitation links → Cross-instance requests → Revoke access** on the sharing instance. Removing a peer from `PROFILE_SHARE_PEERS` also stops requests between those instances. Existing public short links follow their grant's revocation state.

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

## Diagnostics

To inspect server-side failures, set:

```env
MODE=debug
```

`production` is the default. In debug mode, API errors include limited
diagnostic details and `/api/archives` logs the failing stage.

## Roll back an image

Record the running container's image digest and back up PostgreSQL before upgrading. Set `IMAGE_TAG` to the previous stable version and run `docker compose pull app && docker compose up -d app`. Verify `/api/healthz` and redeem a test link. For an exact digest, override the app image in a Compose override file with `ghcr.io/honahec/s3-signer@sha256:…`. Keep the same database and encryption key; review migration compatibility before reverting an image.

Clean up revoked shared links before rolling back to an image that predates profile sharing. Those images serve links based on the link and profile records alone.
Likewise, clean up revoked cross-instance links before rolling back to an image that predates Profile invitation links.
