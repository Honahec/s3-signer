# S3 Signer

**English** | [中文](README.zh.md)

S3 Signer is a small web service for creating short download links backed by
S3-compatible object storage. Users sign in with PocketID/OIDC, save encrypted
OSS profiles, browse objects, and create public links that redirect to fresh
short-lived presigned URLs.

<!-- release-info:start -->
[Version v2.3.0](https://github.com/Honahec/s3-signer/releases/tag/v2.3.0) · [Changelog](https://github.com/Honahec/s3-signer/blob/v2.3.0/CHANGELOG.md#v230)

<details>
<summary>Changes in v2.3.0</summary>

- Application endpoints accept only GET and/or POST. Use GET for health checks. Download links reject HEAD without consuming a download.
- Confirm link deletion and profile disabling in keyboard-accessible dialogs. The ZIP form shows activity while the archive is being created.
- Stream ZIP64 archives and upload small archives in one storage request.
- Add automated application checks, dependency reviews and runtime image scanning. See the development guide for the pnpm release workflow.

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
