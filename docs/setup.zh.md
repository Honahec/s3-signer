# 部署 S3 Signer

[English](setup.md) | **中文**

## 快速开始

在仓库根目录创建 `.env` 文件。

```bash
cp .env.example .env
```

填写必需的环境变量。

```env
AUTH_SECRET=
OIDC_CLIENT_ID=
OIDC_CLIENT_SECRET=
OIDC_ADMIN_GROUPS=admins
APP_ENCRYPTION_KEY=
```

使用 Compose 自带的 PostgreSQL 时，可采用以下端口和连接配置。

```env
PORT=3000
DATABASE_URL=postgres://s3_signer:s3_signer@postgres:5432/s3_signer
```

运行两次以下命令，分别为 `AUTH_SECRET` 和 `APP_ENCRYPTION_KEY` 生成独立的密钥。

```bash
openssl rand -base64 32
```

拉取镜像并启动服务。

```bash
docker compose pull
docker compose up -d
```

Docker Compose 默认使用最新发布的镜像。

```text
ghcr.io/honahec/s3-signer:latest
```

如需固定镜像版本，在 `.env` 中设置 `IMAGE_TAG`。

```env
IMAGE_TAG=1.2.3
```

## OIDC

在 OIDC 提供方注册以下回调地址。

```text
{PUBLIC_APP_URL}/api/auth/callback/pocketid
```

## 反向代理

两个入口域名可以转发到同一个应用容器。

- `{PUBLIC_APP_URL}` 代理整个应用。
- `{PUBLIC_DOWNLOAD_BASE_URL}/*` 转发至同一应用的 `/download/*`。

应用在 Compose 容器内监听端口 `3000`。
