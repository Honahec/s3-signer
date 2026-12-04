# S3 Signer

[English](README.md) | **中文**

S3 Signer 为兼容 S3 的对象存储生成下载短链接。用户通过 Pocket ID（OIDC）登录后，可以保存加密的 OSS 配置、浏览对象并创建公开链接。每次访问有效链接时，服务都会生成一个短时有效的预签名 URL，并将下载请求重定向到对象存储。

<!-- release-info:start -->
[版本 v2.3.0](https://github.com/Honahec/s3-signer/releases/tag/v2.3.0) · [更新日志](https://github.com/Honahec/s3-signer/blob/v2.3.0/CHANGELOG.md#v230)

<details>
<summary>v2.3.0 更新内容</summary>

- 应用接口仅接受 GET 或 POST。健康检查使用 GET，对下载链接发送 HEAD 会返回 405，也不会消耗下载次数。
- 删除链接和停用配置支持键盘确认；ZIP 表单在实际创建归档期间显示忙碌状态。
- 支持流式 ZIP64 归档，小归档只需一次存储上传请求。
- 增加自动化应用检查、依赖审查和运行镜像扫描。pnpm 发版流程见开发指南。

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
