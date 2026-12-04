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

## 撤销访问权限

使用 Pocket ID v2.17 或更新版本。在 Pocket ID 中限制 S3 Signer 客户端只能由 `OIDC_ADMIN_GROUPS` 中的组访问，并将 **Back-Channel Logout URL** 设为 `{PUBLIC_APP_URL}/api/auth/backchannel-logout`。Pocket ID 需要能访问这个 URL。[Pocket ID 发布说明](https://github.com/pocket-id/pocket-id/releases/tag/v2.17.0)

将 `POCKET_ID_API_KEY` 设置为具有 `users:read` 和 `oidc-clients:read` 权限的 Pocket ID API key，然后重新部署 S3 Signer。应用验证通知签名后结束该用户的网页会话，再检查用户当前的客户端授权和组权限，确认停权后撤销其全部 key。用户失去最后一个允许组或主动撤销授权时会触发检查。需要停止公开下载时，可删除短链、停用相应配置，或撤销创建这些短链时使用的配置分享。配置所有者失去应用访问权限时，接收方需等到所有者恢复权限才能继续使用该配置。

S3 Signer 在启动时及之后每隔 `OIDC_ACCESS_RECHECK_SECONDS` 核对一次访问权限，默认间隔为 300 秒。Pocket ID 查询失败时应用会记录日志并重试。查询尚未恢复时收到有效的登出通知，应用会在核对完成前暂停该用户的 key。权限恢复后，用户需要重新登录并创建新 key。

### 在应用中停用或恢复用户

用 `openssl rand -hex 32` 生成独立的运维凭据并配置到 `OIDC_ACCESS_ADMIN_TOKEN`。在请求中填写目标用户的 OIDC `sub`。停用操作在同一个事务中结束其网页会话并撤销 key，响应中的 `revokedKeys` 为本次撤销数量。

```bash
curl -fsS "$PUBLIC_APP_URL/api/ops/oidc-access" \
  -H "Authorization: Bearer $OIDC_ACCESS_ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"sub":"<oidc-sub>","action":"suspend"}'
```

发送 `"action":"resume"` 可解除本地停用，用户仍需重新完成授权登录。若停权范围也涵盖用户已分享的公开链接，还需撤销相应短链。

## 跨实例配置分享

将两端的 `PUBLIC_APP_URL` 设为各自控制台的 HTTPS 源地址。用 `openssl rand -hex 32` 为每对实例生成独立密钥。在两端分别设置 `PROFILE_SHARE_PEERS`，用 JSON 对象将对方的源地址映射到同一个密钥。源地址保留显式端口，省略末尾的斜杠。例如，在 `https://signer-a.example` 上设置如下环境变量。

```dotenv
PROFILE_SHARE_PEERS='{"https://signer-b.example":"<64-hex-key>"}'
```

在 `https://signer-b.example` 上使用 `https://signer-a.example` 作为 JSON 对象的键，值填入同一个生成的密钥。将此变量保存在服务端配置中。两端执行 `docker compose up -d app` 应用修改。两个实例可以各自使用独立的 Pocket ID 和 PostgreSQL。接收端通过可信的 TLS 证书访问分享端的 HTTPS 应用地址。分享端所有者仍需在控制台逐笔批准跨实例申请。

轮换密钥时，两端都配置新密钥并重新创建应用容器。若要撤销现有权限和对应短链，在分享端打开 **Invitation links → Cross-instance requests → Revoke access**。从 `PROFILE_SHARE_PEERS` 中移除对端会停止实例之间的请求，已发放的公开短链按各自授权的撤销状态处理。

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

回退到支持配置分享之前的镜像时，先清理因撤销分享而失效的短链。旧镜像仅根据短链和配置记录处理下载。
回退到支持配置邀请链接之前的镜像时，同样先清理已撤销跨实例授权对应的短链。
