# S3 Signer 重构计划

实施按阶段直接提交至 main。基线是已发布的 `v2.2.0`（`889b81a`）。参考了本地 Homelab Console 的 `58418f0`、两个仓库的 GitHub 安全设置，以及 S3 Signer 的生产镜像发布流程。下列编号表示实施顺序，文末记录实际验收结果。

## 借鉴什么

| 现状 | S3 Signer 的取舍 |
| --- | --- |
| Homelab Console 在 PR、main 和标签上运行检查，以完整提交 SHA 固定 Actions，并为发布任务单独授予写权限。S3 Signer 目前只有标签推镜像工作流。 | 复用同一套检查覆盖 PR 和发布，继续交付 Linux amd64 的 GHCR 镜像。 |
| 参考项目配置了每周 Dependabot、私密漏洞报告说明、版本钩子和中英双语 CHANGELOG。它还维护 Go、CUE、Starter 迁移和安装分支。 | 采用与 Node、Actions、容器相关的维护流程。用户升级入口仍为 Compose 的镜像标签。 |
| S3 Signer 的远端标签已到 v2.2.0，package.json 为 0.1.0。Docker 采用 Node 24 和 Corepack，仓库尚未声明 packageManager。 | 先把清单版本对齐已发布版本，再启用 pnpm 版本命令。版本号只描述同一份应用产物。 |

## 阶段 1 · 工具链、PR 检查与维护说明

- 在 package.json 精确声明经过干净安装和镜像构建验证的 pnpm 版本，统一开发、CI 和 Docker 的 Node 24 工具链。核对 pnpm-workspace.yaml 的构建脚本许可，以及当前 minimumReleaseAge 为零的取舍。
- 增加 PR 和 main 检查，依次执行冻结锁文件安装、ESLint、Next 路由类型生成与 TypeScript 检查、Vitest、生产构建。复用项目已有命令，让本地可以运行与 CI 相同的检查。仅发布任务持有包写权限。
- 更新 AGENTS.md，保留现有 Next.js 本地文档规则，写入目录职责、实际可执行的检查命令、GET/POST 约定和测试数据规则。命令、目录、发布方式或长期维护偏好发生变化时，随引入变更的提交核对并更新对应段落。开发细节链接到开发指南，版本历史归 CHANGELOG，任务进度归提交记录。保留 CLAUDE.md 对单一指令来源的引用。
- **验收**：干净检出能完成全部检查，普通 fork PR 无需密钥。验证错误类型和失败测试能阻止检查通过，再将稳定的检查名加入 main 的合并规则。

## 阶段 2 · Dependabot 与安全检查

- 在 .github/dependabot.yml 配置根目录 npm（含 pnpm 锁文件）、github-actions、Dockerfile 和 Compose 镜像更新。先确认各 ecosystem 的文件覆盖范围。沿用参考项目的每周一上海时间 09:00，常规 patch/minor 分组、major 独立审查。安全修复走 GitHub 安全更新通道。[Dependabot 配置参考](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference)
- 仓库设置中已观察到 secret scanning 和 push protection 开启，Dependabot security updates 关闭。核对 dependency graph、alerts 与私密报告入口后启用相应功能，新增 SECURITY.md，写清报告渠道与如何脱敏 OSS 凭据、Bearer token 和签名 URL。
- Actions 固定完整 SHA；在 PR 上用 Dependency Review 检查新引入的高危依赖。为 JS/TS 启用 CodeQL 并核验扫描结果。给最终运行镜像增加 Trivy 检查，扫描通过后提升同一个 digest 到正式标签。扫描既有告警建立基线，临时豁免记录原因、负责人和到期日。[Trivy Action](https://github.com/aquasecurity/trivy-action)
- **验收**：查看首次更新日志，确认 pnpm 锁文件、Actions 和容器版本均被识别。使用隔离分支验证检查失败会阻断发布，PR 扫描可在只读权限下工作，审查者能追溯报告到提交或镜像 digest。

## 阶段 3 · pnpm 发版、CHANGELOG 与 GHCR

- 用独立提交将 package.json 对齐 2.2.0。根据 v2.1.6 与 v2.2.0 的差异回填已发布条目，包括新 API Key 接口、旧 PATCH/DELETE 的迁移方式。增加 Unreleased，中英各写用户影响，破坏性变更写替换命令或请求示例。
- 沿用参考仓库的入口 `pnpm version patch|minor|major`。版本钩子从已准备的变更说明生成对应版本小节，验证非空并随 package.json 进入同一提交。发布人员从干净、已同步的 main 创建版本提交与标签，一起推送。项目是 private 应用，pnpm 管理版本，发布目标为 GitHub Release 和 GHCR。
- 标签工作流核对 SemVer、main 归属、清单版本和 CHANGELOG 小节，复用 PR 检查。发布对应镜像后，用同一节变更说明创建 GitHub Release，记录 digest。对重跑和旧标签重试做幂等处理，保护 latest 及同 minor 的移动标签。
- **验收**：在临时克隆和隔离发布目标演练一次 patch、一次缺失变更说明、一次重复发布和一次旧标签重跑。验证失败不会推进正式标签，历史 v2.2.0 仍可拉取。生产首次发布留给维护者指定版本。

## 阶段 4 · 用库替换 ZIP 与分片上传

| 当前实现 | 拟替换方案 | 需要保留的行为 |
| --- | --- | --- |
| lib/s3.ts 与 lib/s3-archive.ts 分别创建 S3Client、解密凭据 | 提取共用的服务端客户端工厂，统一签名、列举、读取与删除的配置构造 | 自定义 HTTPS endpoint、region、path-style、临时凭据、快照位置与当前凭据的组合 |
| lib/s3-multipart.ts 手工拼接 Buffer、分片、完成和中止 | AWS SDK v3 的 @aws-sdk/lib-storage Upload。先测小流走单次上传时的 OSS 权限及校验和兼容性，再确定分片大小和并发上限。[AWS SDK Upload](https://github.com/aws/aws-sdk-js-v3/tree/main/lib/lib-storage) | 流式传输、受限内存、源流异常后中止、失败后无残留分片 |
| lib/zip.ts 手写 ZIP32 头、CRC 和中央目录 | 优先验证 yazl 的 addReadStreamLazy、无压缩模式和 ZIP64，保留归档路径清洗、同名消歧与 flat/preserve 规则。[yazl](https://github.com/thejoshwolfe/yazl) | Unicode 文件名、空文件、目录布局、逐个打开对象流、客户端下载后可解压 |

- 先记录当前版在小文件、多文件和大流上的耗时、峰值内存与请求量。用相同输入验证替换版；先替上传，再替编码，两步可独立审查和回退。
- **验收**：对 PostgreSQL 17 和实际 S3 兼容服务运行生成链接、下载、解压、耗尽次数、换桶、三个入口清理。另测读流失败、上传中止和数据库写入失败后的补偿。使用代表性阿里云 OSS 配置单独验证兼容性；本地 S3 结果单独记录。以可读归档和存储状态为断言，合并只复述旧分片调用顺序的测试。

## 阶段 5 · 控制台结构与交互

- shadcn CLI 确认项目采用 Base UI、base-nova、Tailwind v4 和 Lucide，已有 23 个本地组件。沿用这些组件。Carbon 用于核对交互、内容、键盘和焦点规则。按链接生成、配置、密钥、历史拆分 1,036 行的 dashboard-client.tsx，保留共享的选中配置状态。用一个面板试行参考项目采用的 TanStack Query，验证查询失效、竞态和重试；一次性 token 只留在创建对话框的临时状态，创建和撤销操作避免自动重放。
- 将删除链接和停用配置的 window.confirm 换成已有 AlertDialog。破坏性操作初始焦点置于取消按钮，关闭后回到触发点，删除行后移到合理的后继元素。用 Field 关联标签与错误信息，用已有 Skeleton、Empty 区分加载与空结果，加载失败提供重试。[Carbon 对话框焦点规则](https://carbondesignsystem.com/building-blocks/core/components/modal/accessibility/#focus-handling) · [shadcn Alert Dialog](https://ui.shadcn.com/docs/components/base/alert-dialog)
- 当前 ZIP 进度每 900ms 用计时器推进百分比。改成不定进度，按请求结果显示完成或失败。验证对象表格的键盘选择、选择数量、窄屏操作和长文件名，并覆盖浅色、深色、错误与空状态。[Carbon 数据表格](https://carbondesignsystem.com/building-blocks/core/components/data-table/guidelines/) · [shadcn Table](https://ui.shadcn.com/docs/components/base/table)
- **验收**：Playwright 跑过创建、复制、撤销、失效配置重选、对象搜索、生成及清理。测试桌面与窄屏、仅键盘操作和取消流程；用 axe 检查可自动检测的问题，人工核对焦点和屏幕阅读器状态提示。UI PR 附关键状态截图和操作结果。

## 升级与回退演练

从 v2.2.0 的测试数据库、已加密配置、已有 API Key 和未过期链接启动候选镜像。核对 GET/POST 合约、有效期、下载次数、归档快照及密钥撤销。记录旧镜像 digest，演练 Compose 固定版本回退；若后续引入数据库迁移，先验证旧镜像能否读取升级后的数据。OIDC 移组后的身份同步沿用此前单独立项的决定。

## 实施与验收记录

2026-12-02 在 main 完成五个阶段。维护入口见 [开发指南](development.md)，版本历史见 [CHANGELOG](../CHANGELOG.md)。

- **工具链与安全**。Node 24 CI 通过冻结安装、类型检查、56 项测试和生产构建。临时克隆中引入类型错误和失败断言，两个检查分别返回非零。GitHub 已启用四类 Dependabot 更新、漏洞提醒、安全更新、私密报告和 CodeQL。运行镜像通过 Trivy 的 HIGH/CRITICAL 检查，验收时 Dependabot 和 CodeQL 开放告警均为零。main 的合并规则要求 Application checks。[应用检查](https://github.com/Honahec/s3-signer/actions/runs/46709459014) · [镜像扫描](https://github.com/Honahec/s3-signer/actions/runs/46709459119) · [CodeQL](https://github.com/Honahec/s3-signer/actions/runs/46709456523)
- **发布**。临时克隆中成功执行 `pnpm version patch`，缺少双语说明时版本号保持原值。本地 Docker Registry 验证了发布、同版本重跑、旧版本重跑及移动标签的 digest。GitHub Release 写入通过本地替身演练，生产发版留给单独的版本发布操作。
- **存储与数据**。使用 Pocket ID 登录、PostgreSQL 17、SeaweedFS HTTPS 完成建钥、单文件下载、次数耗尽、ZIP 下载解压、换桶后三种清理入口及撤钥。临时数据库约束强制归档记录插入失败，核对了补偿前后的实际存储对象。阿里云 OSS 使用独立随机前缀验证空文件、中文名、1 KiB 和 9 MiB 对象的归档回读。源对象缺失时中止分片，前缀下无遗留分片，本轮创建的对象均已删除。
- **界面**。Chromium 验证创建、复制、撤销、已停用配置重选、搜索、生成及清理。桌面和 375px 窄屏覆盖危险操作的初始焦点、取消及删除后的焦点恢复、长 Unicode 键名、错误重试、空状态和浅深色主题。五个代表状态通过 axe 的 WCAG 2 A/AA 和 2.1 AA 自动检查。辅助技术检查使用浏览器无障碍树和键盘。
- **回退**。使用 v2.2.0 发布镜像中的应用创建测试数据。候选镜像与按原 digest 固定的 v2.2.0 镜像通过 Compose 依次访问同一测试数据库。两个版本均能用原 API Key 读取记录、用原配置签名并下载原文件，计数连续递增。

### 本地归档对照

在同一主机、同一组对象上，每种输入各生成三次，取中位数。请求数由本地 HTTPS 转发器记录，仅含生成期间的存储请求。RSS 为应用进程每 5 ms 采样的峰值，包含 Node 和 Next.js 基线。耗时单位为毫秒，RSS 单位为 MiB。

| 输入 | v2.2.0 耗时 → 候选版 | 峰值 RSS | 存储请求 |
| --- | --- | --- | --- |
| 1 × 1 KiB | 32 → 39 | 142 → 171 | 4 → 2 |
| 100 × 1 KiB | 538 → 560 | 159 → 182 | 103 → 101 |
| 1 × 32 MiB | 1241 → 616 | 265 → 244 | 8 → 8 |
