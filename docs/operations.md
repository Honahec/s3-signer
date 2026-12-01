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
