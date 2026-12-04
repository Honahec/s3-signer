# API keys and automation

**English** | [中文](api.zh.md)

Application endpoints, including authentication and public downloads, accept only GET and/or POST. Other methods receive HTTP 405. Use GET to check health. A HEAD request to a download link does not consume a download.

Open **API Key** in the signed-in dashboard to create, copy, or revoke a key.
Each new key is bound to one enabled OSS profile and expires after 30 days by
default. Save the `s3s_…` token at creation. The dashboard shows its prefix thereafter.

Key management uses the web OIDC session. `GET /api/api-keys` lists non-revoked
keys. `POST /api/api-keys` takes `name` and optional `profileId` and
`expiresInSeconds`. Omitting `profileId` selects the owner's enabled default
profile. If there is no such profile, pass the UUID of an enabled profile owned
by the same user. `POST /api/api-keys/:id/revoke` revokes a key immediately.
Keys issued before this change keep their original expiration and profile scope.

For CI, set up a dedicated Pocket ID account with access to S3 Signer. Give
that account a separate OSS profile with bucket permissions scoped to the job.
Issue a short-lived key for that profile and store it in the CI secret store.
Use a new key for each rotation and revoke the outgoing key once jobs are updated.

The dashboard updates a profile with `POST /api/oss-profiles/:id`, disables it
with `POST /api/oss-profiles/:id/disable`, and deletes a link with
`POST /api/links/:id/delete`. Send `Content-Type: application/json` for
these session-authenticated actions and for key revocation, including empty requests.

## Profile sharing

In **OSS Profiles**, open the actions for a profile you own and choose **Share profile**.
Select a user who has signed in to this S3 Signer instance. Existing sessions appear in the picker after the user visits the app.
Recipients can use the profile to browse the bucket and generate single-file or ZIP download links in the dashboard.
Profile management and API keys remain under the profile owner's control.

Open the same dialog to revoke a user's access. Short links they created through that share stop issuing storage URLs, and re-sharing leaves those old short links revoked.
Storage URLs already issued remain usable until their configured signing expiration.

With a web OIDC session, `GET /api/oss-profiles/:id/shares` lists eligible accounts and existing shares for an owned profile.
`POST /api/oss-profiles/:id/shares` takes `recipientId` and returns `shareId`.
Send `POST /api/oss-profiles/:id/shares/:shareId/revoke` to revoke that share.
Both mutations require `Content-Type: application/json`.

### Invitation links

Open **OSS Profiles → Invitation links** from the profile's actions menu. Choose how long the link is valid and how many grants it can issue, then copy the generated link before closing the dialog.

- On the sharing instance, open the link, sign in and choose **Accept here**. This uses the same access as **Share profile**.
- On a paired instance, paste the link in **OSS Profiles → Accept invitation**. The owner opens **Invitation links → Cross-instance requests** on the sharing instance and approves the account shown with its instance origin. Use **Refresh status** on the receiving instance to see the shared profile.

Each successful grant consumes one acceptance. Previewing the link and waiting for approval leave all acceptances available. Repeating an acceptance for the same invitation and account gives the same result. Expiration and **Revoke link** stop new acceptances and approvals. Revoke local access in **Share profile** or remote access in **Cross-instance requests** to end an existing grant and invalidate its download links.

The sharing instance keeps the OSS credentials and serves browsing, single-file links, ZIP generation and download history. See the operations guide to configure [cross-instance sharing](operations.md#pair-instances-for-profile-sharing).

## v1 API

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

For a bound key, omit `profile` to use the bound profile. A different UUID or
name returns `403`. A previously issued unbound key uses the owner's active default when `profile`
is omitted. Otherwise pass an active profile's UUID or exact name. Ambiguous
names return `409`; use a UUID instead. Missing or disabled profiles return
`404`. Link status and deletion are limited to the key owner's links and, for
bound keys, to the bound profile; links outside that scope return `404`.
Manage shared profiles and the links created through them using a web session.

```bash
curl -fsS https://gurl.honahec.cc/api/v1/links \
  -H "Authorization: Bearer $S3_SIGNER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"profile":"aliyun-hz","objectKey":"releases/v1.0.0.zip","maxDownloads":10}'
```
