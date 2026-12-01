# API keys and automation

**English** | [中文](api.zh.md)

Application endpoints, including authentication and public downloads, accept only GET and/or POST. Other methods receive HTTP 405. Use GET to check health. A HEAD request to a download link does not consume a download.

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
