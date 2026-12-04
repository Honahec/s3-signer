# S3 Signer

**English** | [中文](README.zh.md)

S3 Signer is a small web service for creating short download links backed by
S3-compatible object storage. Users sign in with PocketID/OIDC, save encrypted
OSS profiles, browse objects, and create public links that redirect to fresh
short-lived presigned URLs.

<!-- release-info:start -->
[Version v2.4.0](https://github.com/Honahec/s3-signer/releases/tag/v2.4.0) · [Changelog](https://github.com/Honahec/s3-signer/blob/v2.4.0/CHANGELOG.md#v240)

<details>
<summary>Changes in v2.4.0</summary>

- Container images include the release version and bilingual changelog notes. The GHCR description links to the corresponding changelog section.
- Update Alpine packages in the runtime image and remove the bundled npm CLI.
- **Pocket ID setup for automatic access revocation.** Use Pocket ID v2.17 or later. In Pocket ID, restrict the S3 Signer OIDC client to the groups listed in `OIDC_ADMIN_GROUPS` and set its **Back-Channel Logout URL** to `{PUBLIC_APP_URL}/api/auth/backchannel-logout`. Pocket ID must be able to reach this URL. Create a Pocket ID API key with `users:read` and `oidc-clients:read`, set it as `POCKET_ID_API_KEY` in S3 Signer, and redeploy the app. This revokes web sessions and API keys when a user withdraws consent or loses access to the allowed groups. Without `POCKET_ID_API_KEY`, automatic revocation is disabled. Operators can also configure `OIDC_ACCESS_ADMIN_TOKEN` to suspend users locally. [Operations guide](https://github.com/Honahec/s3-signer/blob/v2.4.0/docs/operations.md#revoke-access)
- New API keys bind to one enabled profile and expire after 30 days by default. Clients that omit `profileId` use their owner's enabled default profile.
- Share OSS profiles with other signed-in S3 Signer users. Revoking a share removes their access and disables the download links they created through it.
- Create profile invitation links with an expiration and a maximum number of acceptances. Users on the same instance accept directly, and the owner approves requests from paired instances.

</details>
<!-- release-info:end -->

## Features

- Pocket ID login with group access control and configurable session and key revocation.
- Encrypted storage credentials for S3-compatible services such as Aliyun OSS.
- Object browser with keyword search.
- Link creation, link history, soft delete, and cleanup support.
- ZIP batch downloads that generate a temporary archive object and expose it
  through the same signed download flow.
- Public download endpoint that generates a new presigned URL for each request.
- Docker deployment with PostgreSQL persistence.

## Getting started

Deploy the app and PostgreSQL with Docker Compose, register the Pocket ID callback, then add an OSS profile in the dashboard. [Deployment guide](docs/setup.md)

- [API keys and automation](docs/api.md)
- [Upgrades, diagnostics and storage permissions](docs/operations.md)
- [Local development and checks](docs/development.md)
- [Report a security issue](SECURITY.md)
