# S3 Signer

**English** | [中文](README.zh.md)

S3 Signer is a small web service for creating short download links backed by
S3-compatible object storage. Users sign in with PocketID/OIDC, save encrypted
OSS profiles, browse objects, and create public links that redirect to fresh
short-lived presigned URLs.

## Features

- PocketID/OIDC login with admin group access control.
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
- [Changelog](CHANGELOG.md)
- [Report a security issue](SECURITY.md)
