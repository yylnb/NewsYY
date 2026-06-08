# NewsYY-v2

NewsYY-v2 是一个 AI 每日晨报项目。它把新闻检索、AI 写作、HTML 邮件渲染、邮件发送、用户偏好、发送记录和运营后台串成一条完整链路，让用户可以每天收到一封结构化中文晨报。

当前项目已经不是最初的单按钮原型，而是一个小型产品雏形：前端用 Next.js 提供控制台页面，后端用独立 Node HTTP 服务承载 API，数据库用 PostgreSQL + Prisma 保存用户、会话、偏好和发送记录。

## 项目定位

NewsYY-v2 负责最终用户体验：

- 用户登录、订阅状态和退订。
- 用户偏好问卷和个性化晨报配置。
- 晨报生成、邮件发送和发送记录。
- 历史页和后台运维页。

仓库里的 `article-source-hub/` 是独立子项目，定位是“文章来源池”。它负责采集 RSS 和微信公众号文章、入库去重、打标签并提供文章查询 API。它可以服务 NewsYY-v2，但不和主应用强绑定。

## 当前能力

- 手动发送：在首页触发今日晨报发送，并按用户限制每日成功发送 2 封，避免误触和重复测试造成邮件轰炸。
- AI 生成：优先基于 Article Source Hub 入库素材生成稳定 JSON，再渲染为邮件内容。
- 邮件投递：通过 Resend 发送 HTML 邮件。
- 用户系统：邮箱验证码登录、密码登录、会话 token、账号管理、结构化反馈、订阅启停和退订链接。
- 偏好设置：细主题、按主题拆分的预设关键词/自定义关键词、排除词、内容风格、常看来源。
- 定时发送：`npm run send:scheduled` 支持按用户设定时间发送、失败重试和同日去重。
- 历史记录：普通用户查看最近发送状态、日期、收件邮箱和晨报摘要；技术信息默认折叠，完整晨报可按需展开，移动端发送列表分页展示。
- 管理后台：查看用户数、成功率、健康检查、来源配置、用户反馈、发送记录、失败日志、已评分文章评分，并基于历史内容手动重发。
- 文章来源池：`article-source-hub/` 支持 RSS / WeChat 采集、可配置模型四维评分、AI 编辑标题、规则打标和文章查询 API。

## 技术栈

- 前端：Next.js 15、React 19、TypeScript
- 后端：Node.js 原生 HTTP server、TypeScript transform types
- 数据库：PostgreSQL、Prisma 7
- 邮件：Resend
- 搜索：Article Source Hub 优先，素材不足时回退智谱搜索；后续可接 SearXNG
- 生成：DeepSeek / MiMo，可在 `/admin` 配置不同环节使用的模型
- 样式：全局 CSS + design tokens

## 运行方式

安装依赖：

```bash
npm install
```

分别启动前后端：

```bash
npm run dev
npm run dev:backend
```

或同时启动：

```bash
npm run dev:all
```

`dev:all` 会同时启动前端、主后端和 `article-source-hub`。如果只启动主后端，晨报生成会连不上 `http://127.0.0.1:3200`，进而尝试智谱兜底。

默认地址：

- 首页：`http://localhost:3000`
- 历史页：`http://localhost:3000/history`
- 偏好页：`http://localhost:3000/preferences`
- 账号管理页：`http://localhost:3000/account`
- 后台页：`http://localhost:3000/admin`
- 后端：`http://localhost:3001`
- 健康检查：`http://localhost:3001/api/health`

Windows PowerShell 如果拦截 `npm.ps1`，使用 `npm.cmd run <script>`。

## Linux 部署与自动任务

生产环境不要把 `npm run send:scheduled` 当成长驻服务。它是一次性扫描脚本：执行一次，检查 active 用户、到点用户和同日去重，完成后进程退出。每天自动运行要交给 Linux cron。

当前云端部署已在 Ubuntu + 腾讯云 CVM 上跑通。推荐生产拓扑：

```text
公网浏览器
  -> Nginx 80/443
     -> /              proxy 到 127.0.0.1:3000，Next.js 前端
     -> /api-backend/  proxy 到 127.0.0.1:3001，独立主后端

服务器本机
  -> 127.0.0.1:3200，Article Source Hub
  -> PostgreSQL，newsyy_v2 数据库，public 与 article_source_hub schema
```

外部浏览器访问后端接口时会看到 `/api-backend/api/...`，这是 Nginx 暴露主后端的公网路径前缀。服务器内部排查时仍直接访问 `http://127.0.0.1:3001/api/...`。Article Source Hub 不建议公网暴露，内部健康检查地址是 `http://127.0.0.1:3200/health`。

Ubuntu 基础安装示例：

```bash
sudo apt update && sudo apt install -y git nginx postgresql postgresql-contrib build-essential curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo npm install -g pm2
```

`npm 10.x` 可用于当前部署，不必强行升级到 npm 11。全局安装 PM2 使用 `sudo npm install -g pm2`，项目目录内的 `npm ci` 不要使用 `sudo`。

推荐常驻服务：

```bash
# 前端，默认 3000
npm run start

# 主后端，默认 3001
npm run start:backend

# Article Source Hub，默认 3200
cd article-source-hub
npm run start
```

实际生产可用 PM2 或 systemd 托管这些常驻服务，再用 Nginx 只暴露前端和主后端。Article Source Hub、wechat-article-exporter 和 PostgreSQL 默认只监听本机或内网。

PM2 启动示例：

```bash
cd /www/NewsYY && pm2 start "npm run start" --name newsyy-frontend && pm2 start "npm run start:backend" --name newsyy-backend
cd /www/NewsYY/article-source-hub && pm2 start "npm run start" --name article-source-hub
pm2 save
```

如果重复启动后出现两个前端或两个后端，最干净的处理方式是短暂停机后重建唯一一组进程：

```bash
pm2 delete newsyy-frontend newsyy-backend article-source-hub
cd /www/NewsYY && pm2 start "npm run start" --name newsyy-frontend && pm2 start "npm run start:backend" --name newsyy-backend && cd /www/NewsYY/article-source-hub && pm2 start "npm run start" --name article-source-hub
pm2 save
```

推荐 cron：

```cron
# 如果服务器使用 UTC 时区：北京时间 05:00 等于前一天 UTC 21:00
0 21 * * * cd /path/to/NewsYY-v2 && /usr/bin/npm run collect:sources >> /path/to/NewsYY-v2/logs/article-collect.log 2>&1

# 每 5 分钟扫描一次，脚本内部会判断用户 scheduledSendTime 和同日去重
*/5 * * * * cd /path/to/NewsYY-v2 && /usr/bin/npm run send:scheduled >> /path/to/NewsYY-v2/logs/scheduled-brief.log 2>&1
```

如果服务器时区已经设置为 `Asia/Shanghai`，采集任务可写成 `0 5 * * *`。发送扫描仍建议保留 `*/5 * * * *`，因为脚本内部会跳过未到点用户和今天已发送用户。

生产 cron 建议先创建日志目录，并给 5 分钟扫描加锁，避免某次发送超过 5 分钟后并发重入：

```bash
mkdir -p /www/NewsYY/logs
```

```cron
0 5 * * * cd /www/NewsYY && /usr/bin/npm run collect:sources >> /www/NewsYY/logs/article-collect.log 2>&1
*/5 * * * * flock -n /tmp/newsyy-send-scheduled.lock bash -lc 'cd /www/NewsYY && /usr/bin/npm run send:scheduled >> /www/NewsYY/logs/scheduled-brief.log 2>&1'
```

添加后用 `crontab -l` 检查，用 `sudo systemctl status cron --no-pager` 确认 cron 正在运行。

## 环境变量

复制 `.env.example` 为 `.env` 后填写真实值：

```env
RESEND_API_KEY=
ZHIPU_API_KEY=
DEEPSEEK_API_KEY=
DEEPSEEK_CHAT_COMPLETIONS_URL=https://api.deepseek.com/chat/completions
DEEPSEEK_MODEL=deepseek-v4-pro
DEEPSEEK_SECTION_MODEL=deepseek-v4-pro
DEEPSEEK_SUMMARY_MODEL=deepseek-v4-pro
MIMO_API_KEY=
MIMO_CHAT_COMPLETIONS_URL=
ZHIPU_SEARCH_ENGINE=search_std
SEARCH_PROVIDER=hybrid
ARTICLE_SOURCE_HUB_BASE_URL=http://127.0.0.1:3200
ARTICLE_SOURCE_HUB_API_KEY=replace-with-a-long-random-string
ARTICLE_SOURCE_HUB_MIN_RESULTS=3
SCHEDULED_SEND_MAX_ATTEMPTS=3
SCHEDULED_SEND_RETRY_DELAY_MS=60000
EMAIL_FROM=NewsYY <DailyBrief@newsyy.top>
BRIEF_EMAIL_FROM=NewsYY <Brief@newsyy.top>
VERIFY_EMAIL_FROM=NewsYY <Vertify@newsyy.top>
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsyy_v2?schema=public
AUTH_SECRET=replace-with-a-long-random-string
ADMIN_API_TOKEN=replace-with-a-long-random-string
USE_MOCK_SERVICES=false
BACKEND_PORT=3001
BACKEND_PUBLIC_URL=http://localhost:3001
FRONTEND_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001
```

关键说明：

- `AUTH_SECRET` 用于验证码和会话 token 的哈希盐，修改后旧会话会失效。
- `ADMIN_API_TOKEN` 是后台页面的独立管理员令牌，不复用普通用户登录态。
- `BRIEF_EMAIL_FROM` 用于晨报发送和后台重发，`VERIFY_EMAIL_FROM` 用于登录验证码；未配置时都会回退到旧的 `EMAIL_FROM`。
- `USE_MOCK_SERVICES=true` 可跳过真实供应商调用，适合本地 UI 和 API 联调。
- `DEEPSEEK_CHAT_COMPLETIONS_URL` 和 `MIMO_CHAT_COMPLETIONS_URL` 是 OpenAI-compatible Chat Completions 接口地址；MiMo 只有在后台启用并配置 `MIMO_API_KEY` 与 `MIMO_CHAT_COMPLETIONS_URL` 后才会被调用。
- 模型用途通过 `/admin` 的“模型配置”维护，默认配置文件是 `config/model-config.json`：评分单评使用 `deepseek-v4-flash`，主题整合和最终整合使用 `deepseek-v4-pro`。后台保存后会尽量同步到 Article Source Hub。
- 后台只配置供应商启用状态、单评/双评和模型选择，不编辑 API Key 或 Base URL，避免密钥进入浏览器。
- `SEARCH_PROVIDER=hybrid` 会优先查询 Article Source Hub，入库文章不足时再回退智谱搜索；也可设为 `article-source-hub`、`zhipu` 或 `searxng`。
- `ARTICLE_SOURCE_HUB_BASE_URL` 指向本机 Article Source Hub 服务，默认开发地址建议为 `http://127.0.0.1:3200`。
- `ARTICLE_SOURCE_HUB_API_KEY` 必须和 `article-source-hub/.env` 里的 `ARTICLE_HUB_API_KEY` 完全一致。
- `.env` 每行不要在变量名和 `=` 之间加空格，例如应写 `ARTICLE_SOURCE_HUB_API_KEY=xxx`，不要写 `ARTICLE_SOURCE_HUB_API_KEY = xxx`。
- 生产环境通过 Nginx 暴露后端时，`NEXT_PUBLIC_API_BASE_URL` 应写成外部可访问地址，例如 `https://example.com/api-backend`；服务器内部脚本仍使用 `ARTICLE_SOURCE_HUB_BASE_URL=http://127.0.0.1:3200`。
- `DATABASE_URL` 要先确认指向安全的本地或开发库，再运行迁移。

## 常用命令

```bash
npm run typecheck
npm run build
npm run db:generate
npm run db:migrate
npm run db:studio
npm run collect:sources
npm run send:scheduled
npm run send:with-collect
```

数据库相关约束：

- 修改 `prisma/schema.prisma` 后需要执行 `npm run db:generate`。
- `npm run db:migrate` 会修改数据库结构，执行前确认 `DATABASE_URL`。
- 当前主项目用户偏好依赖 `selectedKeywordsJson` / `customKeywordsJson` 和 `scheduledSendTime` 字段；拉取新代码后需要在确认目标库后执行 `npm run db:migrate`。
- 定时脚本依赖数据库记录去重；缺少 `DATABASE_URL` 时不应自动发送。
- `npm run collect:sources` 只调用 Article Source Hub 的 `/api/collect/run` 完成入库、评分和打标，适合作为每天北京时间 05:00 的生产采集任务。
- 首次部署后应先把 `config/source-config.json` 同步到 Article Source Hub，否则采集返回可能是 `runs: []`。可在后台“素材来源池”保存一次，或直接调用 `POST http://127.0.0.1:3200/api/source-config`。
- `npm run send:with-collect` 会先采集再执行定时日报发送，保留为手动端到端联调入口，不建议作为生产 cron 主入口。
- 来源运营配置在 `config/source-config.json`，也可以在 `/admin` 的“素材来源池”板块维护；公众号和 RSS/RSSHub 网站会同步为 Article Source Hub 的优先入库来源。

## 核心流程

手动发送：

```text
前端首页
  -> POST /api/send-brief
  -> 校验登录用户与订阅状态
  -> 搜索候选新闻
  -> 后台配置的模型生成晨报 JSON
  -> 渲染 HTML 邮件
  -> Resend 发送
  -> 写入 SendRecord
  -> 前端展示结果和预览
```

定时发送：

```text
cron / 手动执行 npm run send:scheduled
  -> 查找 active 用户
  -> 没有 active 用户时结束，不回退到固定收件人
  -> 跳过未到用户 scheduledSendTime 的用户
  -> 检查当天同邮箱是否已成功发送
  -> 有限重试
  -> 使用稳定 Resend 幂等键
  -> 写入发送记录
```

偏好生成：

```text
用户选择细主题
  -> 按主题保存预设关键词和自定义关键词
  -> 保存北京时间 scheduledSendTime，默认 08:00
  -> Article Source Hub 按细主题取最近 24 小时素材
  -> 24 小时窗口内按同一新鲜度处理，窗口外才降权或丢弃
  -> 当前主题只使用当前主题关键词做偏好加分
  -> tag 命中排除词时本地排序扣 30 分，不直接把文章删除
  -> 每个主题按摘要型 2 条、标准型 4 条、深度型 8 条选材
  -> 已评分候选不满时，先用 Article Source Hub 站内宽搜补齐，仍不足才调用智谱
  -> 条目标题优先使用 Article Source Hub 的 AI 编辑标题，原始标题保留为 originalTitle 供后台溯源
  -> 栏目整合模型逐条总结已选素材，不能合并、删除或替换
  -> 最终整合模型只整理标题、开场摘要和今日重点
  -> 全文标题固定为“NewsYY每日晨报 | 具体新闻主线”，不再包含日期；标题和开场摘要宁愿稍长，也不能硬截断实体、金额或半句话
```

这里的边界很重要：用户自由输入不直接拼进外部搜索 query，避免触发供应商风控。

关键词保存有两个层次：`selectedKeywordsJson` 保存用户点击的网站预设关键词，`customKeywordsJson` 保存用户手写关键词。`includeKeywords` 保留为派生扁平文本，用于兼容旧展示、AI prompt 和旧逻辑。

## 主要 API

普通接口：

- `GET /api/health`
- `POST /api/send-brief`
- `GET /api/send-records`
- `GET /api/send-records/:runId`
- `GET /api/send-quota`

普通发送记录接口必须携带普通用户会话 `Authorization: Bearer <token>`，只返回当前 `userId` 绑定的记录；旧的未绑定记录只在管理后台可见。
`GET /api/send-quota` 返回当前用户当天北京时间内的成功发送数量、每日上限和剩余额度；首页手动发送按钮会按这个额度禁用，后端 `POST /api/send-brief` 仍会做最终拦截。

认证和用户：

- `POST /api/auth/request-code`
- `POST /api/auth/verify-code`
- `POST /api/auth/login-password`
- `POST /api/auth/set-password`
- `GET /api/me`
- `POST /api/account/profile`
- `POST /api/account/email/request-code`
- `POST /api/account/email/confirm`
- `POST /api/account/feedback`
- `POST /api/subscription`
- `GET /api/unsubscribe?token=...`

偏好：

- `GET /api/preferences`
- `POST /api/preferences`
- `POST /api/preferences/suggestions`

后台：

- `GET /api/admin/overview`
- `GET /api/admin/rated-articles`
- `GET /api/admin/source-config`
- `GET /api/admin/send-records`
- `GET /api/admin/send-records/:runId`
- `GET /api/admin/feedback`
- `POST /api/admin/resend`

## 目录结构

- `app/`：Next.js 页面入口。
- `components/`：首页、历史页、偏好页和后台控制台组件。
- `backend/`：独立 Node HTTP 后端。
- `lib/brief/`：晨报生成、搜索、发送记录和时间工具。
- `lib/auth/`：登录、会话、订阅和偏好服务。
- `lib/admin/`：后台鉴权、指标、失败日志和重发服务。
- `lib/email/`：邮件 HTML 渲染。
- `lib/vendors/`：智谱、DeepSeek、Resend、SearXNG 等外部服务适配。
- `prisma/`：主项目数据库 schema 和迁移。
- `scripts/`：定时发送脚本和开发辅助脚本。
- `styles/`：设计 token 和全局样式。
- `article-source-hub/`：文章来源池独立子项目。
- `docs/`：规划、接口、设计和历史记录文档。

## 文档索引

重要入口：

- [开发经验记录](EXPERIENCE.md)
- [项目介绍](docs/planning/OVERVIEW.md)
- [开发计划](docs/planning/PLAN.md)
- [接口约定](docs/api/api-contract.md)
- [Prompt 设计](docs/design/PROMPT_DESIGN.md)
- [前端样式指南](docs/design/frontend-style.md)
- [视觉设计记录](docs/design/STYLE_DESIGN-2.md)
- [图片自然融合设计记录](docs/design/image-blending.md)
- [Article Source Hub 参考](docs/article-source-hub/REFERENCE.md)

开发流水：

- [第 1 轮开发记录](docs/history/CHAT-1.md)
- [第 2 轮开发记录](docs/history/CHAT-2.md)
- [第 3 轮开发记录](docs/history/CHAT-3.md)
- [第 4 轮开发记录](docs/history/CHAT-4.md)
- [第 5 轮开发记录](docs/history/CHAT-5.md)
- [第 6 轮开发记录](docs/history/CHAT-6.md)
- [第 7 轮开发记录](docs/history/CHAT-7.md)
- [第 8 轮开发记录](docs/history/CHAT-8.md)
- [第 9 轮开发记录](docs/history/CHAT-9.md)
- [第 10 轮开发记录](docs/history/CHAT-10.md)
- [第 11 轮开发记录](docs/history/CHAT-11.md)
- [第 12 轮开发记录](docs/history/CHAT-12.md)
- [第 13 轮部署记录](docs/history/CHAT-13.md)

## 当前注意事项

- 根目录保留 `README.MD` 和 `EXPERIENCE.md`，其他长期文档放在 `docs/`。
- 中文文档在 Windows PowerShell 中读取时建议显式使用 `-Encoding utf8`。
- 后端是独立服务，前端依赖 `NEXT_PUBLIC_API_BASE_URL` 指向它。
- 管理后台需要 `.env` 里的 `ADMIN_API_TOKEN`。
- Article Source Hub 使用独立 Prisma schema：`article_source_hub`，不要直接用它的 Prisma schema 推送主项目 `public` schema。
- 云端生产环境的 `/api-backend` 是 Nginx 路由前缀，不是后端代码里的真实 API 前缀。
