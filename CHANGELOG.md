# Changelog

## Unreleased

## v2.4.0

### English

- Container images include the release version and bilingual changelog notes. The GHCR description links to the corresponding changelog section.
- Update Alpine packages in the runtime image and remove the bundled npm CLI.
- Configure Pocket ID to revoke a user's web sessions and API keys after consent or group access is withdrawn. Operators can also suspend a user locally.
- New API keys bind to one enabled profile and expire after 30 days by default. Clients that omit `profileId` use their owner's enabled default profile.
- Share OSS profiles with other signed-in S3 Signer users. Revoking a share removes their access and disables the download links they created through it.
- Create profile invitation links with an expiration and a maximum number of acceptances. Users on the same instance accept directly, and the owner approves requests from paired instances.

### 中文

- 容器镜像附带版本号和中英文更新说明，GHCR 的镜像简介链接到对应版本的更新日志。
- 更新运行镜像中的 Alpine 系统包，并移除内置的 npm 命令行工具。
- 配置 Pocket ID 联动后，用户撤销应用授权或失去允许组时会撤销其网页会话和 API key。运维也可以在应用中停用用户。
- 新 API key 绑定一个启用的 profile，默认有效期为 30 天。省略 `profileId` 的请求将使用所有者启用的默认配置。
- 可将 OSS 配置分享给其他已登录的 S3 Signer 用户。撤销分享会移除对方的访问权限，并使对方通过此次分享创建的下载短链失效。
- 可创建带有效期和接受次数上限的配置邀请链接。同实例用户可直接接受，来自已配对实例的申请须经配置所有者批准。

## v2.3.0

### English

- Application endpoints accept only GET and/or POST. Use GET for health checks. Download links reject HEAD without consuming a download.
- Confirm link deletion and profile disabling in keyboard-accessible dialogs. The ZIP form shows activity while the archive is being created.
- Stream ZIP64 archives and upload small archives in one storage request.
- Add automated application checks, dependency reviews and runtime image scanning. See the development guide for the pnpm release workflow.

### 中文

- 应用接口仅接受 GET 或 POST。健康检查使用 GET，对下载链接发送 HEAD 会返回 405，也不会消耗下载次数。
- 删除链接和停用配置支持键盘确认；ZIP 表单在实际创建归档期间显示忙碌状态。
- 支持流式 ZIP64 归档，小归档只需一次存储上传请求。
- 增加自动化应用检查、依赖审查和运行镜像扫描。pnpm 发版流程见开发指南。

## v2.2.0

### English

- Create profile-scoped API keys in the dashboard and use the v1 API to publish individual files and ZIP archives.
- **Breaking:** Update dashboard API clients to use POST. Replace `PATCH /api/oss-profiles/:id` with POST at the same path. Send POST to `/api/oss-profiles/:id/disable` or `/api/links/:id/delete` in place of DELETE. Use the JSON content type.

### 中文

- 可在控制台签发绑定存储配置的 API Key，并通过 v1 接口分享单个文件或 ZIP 归档。
- **破坏性变更：** 更新配置改用相同路径的 POST。停用配置、删除链接分别向 `/api/oss-profiles/:id/disable`、`/api/links/:id/delete` 发送 POST。请求使用 JSON 内容类型。
