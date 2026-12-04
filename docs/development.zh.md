# 本地开发

[English](development.md) | **中文**

使用 Node 24（`nvm use` 会读取 `.nvmrc`）以及 package.json 指定的 pnpm 版本。在仓库根目录执行以下命令。

```sh
npm install --global "$(node -p 'require("./package.json").packageManager')"
pnpm install --frozen-lockfile
pnpm check
```

`pnpm lint` 使用 ESLint 检查 Next.js Core Web Vitals、React Hooks 和 TypeScript 规则。再次运行时会复用 `node_modules/.cache/eslint/` 下基于文件内容的缓存。升级 lint 插件后可删除此目录，强制在本地全量扫描。CI 每次使用新的 lint 缓存。

进行交互式开发时，先配置 PostgreSQL 并填写环境变量，然后执行 `pnpm dev`。[环境变量示例](../.env.example)

本地调试 UI 或 API 时，可以启用开发用登录旁路。

```env
LOCAL_DEV_AUTH_BYPASS=true
```

只有当 `AUTH_URL`、`NEXTAUTH_URL` 或 `PUBLIC_APP_URL` 指向 localhost 或 `127.0.0.1` 时，这项设置才会生效。`next build` 期间会禁用该功能。

管理 API Key 和分享 OSS 配置需要 OIDC 会话。集成测试使用本地测试账号、临时存储桶和专门生成的密钥。

## 版本管理与发布

在更新日志的 Unreleased 小节填写中英文发布说明并提交。破坏性变更应写明迁移步骤。在干净且已同步的 main 分支运行 `pnpm version patch`、`pnpm version minor` 或 `pnpm version major`。核对生成的版本提交和标签，然后执行 `git push --atomic origin main vX.Y.Z` 将两者一起推送。[更新日志](../CHANGELOG.md)

版本命令会更新两份 README 中的版本号、发布链接和对应语言的更新说明，GHCR 包页面读取已关联仓库的 README 作为介绍。标签工作流会验证版本号、检查提交是否属于 main、运行应用检查并扫描镜像。发布时，OCI 元数据会记录版本号和更新日志链接。镜像的 `io.github.honahec.s3-signer.changelog` 标签和 GitHub Release 都使用同一版本条目的中英文说明。GitHub Release 还会记录镜像摘要。

需要用当前工作流重试已有标签时，运行 `gh workflow run publish-image.yml --ref main -f tag=vX.Y.Z`。工作流会根据该标签的更新日志同步 Release 说明。
