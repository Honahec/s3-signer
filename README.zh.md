# S3 Signer

[English](README.md) | **中文**

S3 Signer 为兼容 S3 的对象存储生成下载短链接。用户通过 Pocket ID（OIDC）登录后，可以保存加密的 OSS 配置、浏览对象并创建公开链接。每次访问有效链接时，服务都会生成一个短时有效的预签名 URL，并将下载请求重定向到对象存储。

<!-- release-info:start -->
[版本 v2.4.0](https://github.com/Honahec/s3-signer/releases/tag/v2.4.0) · [更新日志](https://github.com/Honahec/s3-signer/blob/v2.4.0/CHANGELOG.md#v240)

<details>
<summary>v2.4.0 更新内容</summary>

- 容器镜像附带版本号和中英文更新说明，GHCR 的镜像简介链接到对应版本的更新日志。
- 更新运行镜像中的 Alpine 系统包，并移除内置的 npm 命令行工具。
- **配置 Pocket ID 自动撤权。** 使用 Pocket ID v2.17 或更新版本。在 Pocket ID 中为 S3 Signer 的 OIDC 客户端启用组限制，允许组与 `OIDC_ADMIN_GROUPS` 保持一致，并将 **Back-Channel Logout URL** 设为 Pocket ID 可访问的 `{PUBLIC_APP_URL}/api/auth/backchannel-logout`。创建具有 `users:read` 和 `oidc-clients:read` 权限的 Pocket ID API key，将其填入 S3 Signer 的 `POCKET_ID_API_KEY` 后重新部署应用。用户撤销应用授权或失去允许组时，其网页会话和 API key 会被撤销。留空 `POCKET_ID_API_KEY` 时，自动撤权不启用。运维也可配置 `OIDC_ACCESS_ADMIN_TOKEN` 在应用中停用用户。[运维指南](https://github.com/Honahec/s3-signer/blob/v2.4.0/docs/operations.zh.md#%E6%92%A4%E9%94%80%E8%AE%BF%E9%97%AE%E6%9D%83%E9%99%90)
- 新 API key 绑定一个启用的 profile，默认有效期为 30 天。省略 `profileId` 的请求将使用所有者启用的默认配置。
- 可将 OSS 配置分享给其他已登录的 S3 Signer 用户。撤销分享会移除对方的访问权限，并使对方通过此次分享创建的下载短链失效。
- 可创建带有效期和接受次数上限的配置邀请链接。同实例用户可直接接受，来自已配对实例的申请须经配置所有者批准。

</details>
<!-- release-info:end -->

## 功能

- 使用 Pocket ID 登录，按组控制访问权限，支持联动撤销网页会话和 API key。
- 加密保存阿里云 OSS 等兼容 S3 的服务凭据。
- 按关键词搜索桶内对象。
- 创建下载链接、查看历史记录、软删除链接和清理失效链接。
- 将多个对象打包为临时 ZIP，通过同样的签名流程下载。
- 使用 Docker 部署服务，并通过 PostgreSQL 持久化数据。

## 快速开始

使用 Docker Compose 部署应用和 PostgreSQL，在 Pocket ID 注册回调地址，然后在控制台添加一个 OSS 配置。[部署指南](docs/setup.zh.md)

- [API Key 与自动化](docs/api.zh.md)
- [升级、故障排查与存储权限](docs/operations.zh.md)
- [本地开发与检查](docs/development.zh.md)
- [报告安全问题](SECURITY.md)
