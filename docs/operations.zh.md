# 运维 S3 Signer

[English](operations.md) | **中文**

## 升级镜像

更新应用镜像并重新创建应用容器。

```bash
docker compose pull app
docker compose up -d app
```

## 从 v1 升级至 v2

v2 的 `docker-compose.yml` 从环境变量读取 `DATABASE_URL`。如果沿用 v1 的数据库，请确保连接串中的密码与现有 PostgreSQL 用户的密码一致。需要修改密码时，替换示例里的密码后再执行以下命令。

```bash
docker compose exec postgres psql -U s3_signer -d s3_signer -c "ALTER USER s3_signer WITH PASSWORD 'your-new-password';"
docker compose pull app
docker compose up -d app
```

## OSS RAM 权限

给应用保存的 OSS AccessKey 授予目标桶和对象所需的权限。

```text
oss:ListObjects
oss:GetBucketInfo
oss:GetObject
oss:PutObject
oss:DeleteObject
oss:AbortMultipartUpload
```

测试存储配置会使用 `oss:GetBucketInfo`。创建和上传 ZIP（含分片上传）需要 `oss:PutObject`。分片上传失败后，应用使用 `oss:AbortMultipartUpload` 清理未完成的上传。手动删除归档或清理失效归档时，应用使用 `oss:DeleteObject` 删除临时 ZIP。

## 故障排查

默认运行模式为 `production`。排查服务端错误时可设置以下变量。

```env
MODE=debug
```

调试模式会在 API 错误中返回有限的诊断信息，并在 `/api/archives` 日志中记录失败阶段。

## 回退镜像

升级前，记录运行中容器的镜像摘要并备份 PostgreSQL。将 `IMAGE_TAG` 设为上一个稳定版本，执行 `docker compose pull app && docker compose up -d app`。用 GET 检查 `/api/healthz`，然后访问测试链接并确认能下载文件。若要精确指定镜像，在 Compose 覆盖文件中将应用镜像设为 `ghcr.io/honahec/s3-signer@sha256:…`。回退时使用相同的数据库和加密密钥，并提前确认旧镜像兼容已执行的数据库迁移。
