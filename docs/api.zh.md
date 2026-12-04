# API Key 与自动化

[English](api.md) | **中文**

应用接口仅接受各自声明的 GET 或 POST，包括认证和公开下载接口。其他方法返回 HTTP 405。健康检查使用 GET。对下载链接发送 HEAD 不会消耗下载次数。

登录后，打开控制台的 **API Key** 页签创建、复制或撤销密钥。新密钥绑定一个启用的 OSS 配置，默认有效期为 30 天。创建时保存完整的 `s3s_…` 令牌，之后控制台只显示前缀。

密钥管理使用网页端的 OIDC 会话。`GET /api/api-keys` 列出尚未撤销的密钥。`POST /api/api-keys` 接受 `name`，可选字段为 `profileId` 和 `expiresInSeconds`。省略 `profileId` 时使用所有者启用的默认配置。若没有启用的默认配置，请传入该用户拥有的启用配置 UUID。`POST /api/api-keys/:id/revoke` 立即撤销密钥。过去签发的密钥沿用原有效期和配置范围。

为 CI 设置有权访问 S3 Signer 的专用 Pocket ID 账号，并为该账号创建权限仅覆盖任务所需存储桶或路径的 OSS 配置。为该配置签发短期密钥，存入 CI 的密钥存储。轮换时先更新任务使用的密钥，再撤销旧密钥。

控制台使用 `POST /api/oss-profiles/:id` 更新配置，使用 `POST /api/oss-profiles/:id/disable` 停用配置，使用 `POST /api/links/:id/delete` 删除链接。这些使用会话认证的操作和密钥撤销都要求设置 `Content-Type: application/json`，请求体为空时也需要设置。

## 分享 OSS 配置

在 **OSS Profiles** 中打开自己拥有的配置的操作菜单，选择 **Share profile**，然后选择曾登录当前 S3 Signer 实例的用户。已有会话的用户再次访问应用后会出现在列表中。接收方可以在控制台浏览对象，生成单文件或 ZIP 下载短链。配置管理和 API Key 由配置所有者控制。

在同一个对话框中可以撤销某位用户的访问权限。对方通过此次分享创建的短链随即停止签发存储 URL，重新分享也不会恢复这些旧短链。已经签发的存储 URL 在其预签名有效期内仍可使用。

使用网页端的 OIDC 会话，通过 `GET /api/oss-profiles/:id/shares` 查询自己配置的可选接收方和现有分享。`POST /api/oss-profiles/:id/shares` 接收 `recipientId`，返回 `shareId`。通过 `POST /api/oss-profiles/:id/shares/:shareId/revoke` 撤销该次分享。两个写操作都需要 `Content-Type: application/json`。

### 邀请链接

在 **OSS Profiles** 中打开配置的操作菜单，选择 **Invitation links**。设置链接有效期和可发放的授权次数，生成后在关闭对话框之前复制链接。

- 在分享端打开链接，登录后点击 **Accept here**，即可获得和 **Share profile** 相同的权限。
- 在已配对的接收实例中，打开 **OSS Profiles → Accept invitation** 并粘贴链接。所有者在分享端的 **Invitation links → Cross-instance requests** 中查看接收方账号和实例地址，然后批准申请。接收方点击 **Refresh status** 即可看到共享配置。

每次成功发放授权扣减一次。预览和等待审批期间保留全部剩余次数，同一账号重复接受同一个邀请会获得相同结果。过期或点击 **Revoke link** 后，停止接受和批准邀请。已经发放的权限可在本地的 **Share profile** 或跨实例的 **Cross-instance requests** 中撤销，对应的下载短链也会失效。

分享端保存 OSS 凭据，负责浏览对象、生成单文件和 ZIP 短链，并提供下载历史。配对步骤见[跨实例配置分享](operations.zh.md#跨实例配置分享)。

## v1 API

在应用域名上调用以下接口时，请发送 `Authorization: Bearer <token>`。

| 接口 | 用途 |
| --- | --- |
| `POST /api/v1/links` | 为单个 `objectKey` 创建链接。 |
| `POST /api/v1/archives` | 将 1–1000 个 `objectKeys` 流式写入 ZIP。`archiveLayout` 默认为 `preserve`，使用 `flat` 可去掉目录层级。显式指定的 `downloadFilename` 必须以 `.zip` 结尾。 |
| `GET /api/v1/links/:id` | 返回 `{ link }`，包含过期时间与已提供的下载次数 `downloadsServed`。 |
| `POST /api/v1/links/:id/delete` | 删除链接，并同步删除关联的临时 ZIP（如有）。 |

两个创建接口都返回 `201 { url, link }`。`validForSeconds` 默认值为 `86400`，传 `null` 表示永久有效。`maxDownloads` 和 `downloadFilename` 均为可选字段。

密钥已绑定配置时，省略 `profile` 即使用该配置，指定其他 UUID 或名称会返回 `403`。对于过去签发的未绑定密钥，省略 `profile` 时会使用所有者当前启用的默认配置，也可以传入已启用配置的 UUID 或完整名称。如果有多个同名配置，接口返回 `409`，此时应使用 UUID。配置不存在或已停用时返回 `404`。查询与删除仅限密钥所有者的链接，绑定密钥还受配置范围限制。访问范围以外的链接会返回 `404`。
管理共享配置及通过分享创建的链接需要使用网页会话。

```bash
curl -fsS https://gurl.honahec.cc/api/v1/links \
  -H "Authorization: Bearer $S3_SIGNER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"profile":"aliyun-hz","objectKey":"releases/v1.0.0.zip","maxDownloads":10}'
```
