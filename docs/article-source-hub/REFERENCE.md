# Article Source Hub 参考

Article Source Hub 是 NewsYY-v2 仓库内的独立子项目，定位是“文章来源池”和“文章情报库”。它的核心思路是先从可信来源定时采集文章，入库去重并打标签，再给 NewsYY-v2 这样的上层产品提供稳定查询 API。

## 项目边界

Article Source Hub 负责：

- 管理来源列表。
- 采集 RSS 和微信公众号文章。
- 规范化标题、URL、发布时间、摘要和正文。
- 生成去重键，避免重复入库。
- 根据关键词字典做规则标签。
- 提供文章查询 API。
- 记录采集运行状态和错误。

它不负责：

- 生成最终晨报文案。
- 管理 NewsYY-v2 用户和偏好。
- 发送邮件。
- 暴露微信公众号登录态。

NewsYY-v2 仍负责用户体验、晨报生成和邮件发送。Article Source Hub 只提供更稳定的候选文章输入。

## 架构原则

来源和关键词解耦：

```text
来源负责产出文章
文章负责承载内容
标签负责连接关键词
```

采集链路和查询链路分离：

```text
后台定时采集
  -> 入库去重
  -> 下载可用正文
  -> DeepSeek 评分与主题识别
  -> 规则/AI 标签
  -> 查询 API
  -> NewsYY-v2 生成晨报
```

DeepSeek 评分按四个维度输出单项分：重要性 30%、时效性 30%、可读性 15%、可信度 25%。时效性需要显式接收当前北京时间；滚动 24 小时窗口内的文章在“新鲜度”上平等对待，不因为更接近采集时间而额外加分，超过 24 小时或旧闻翻炒才明显降分。可信度结合来源权威性、事实可核验性、引用透明度、标题正文一致性和夸张误导风险判断。

微信公众号只作为后台采集源，不进入用户实时请求路径。`wechat-article-exporter` 依赖登录态和 `X-Auth-Key`，适合定时采集，不适合作为晨报生成时的强依赖。

## 当前实现状态

子项目目录：

```text
article-source-hub/
```

已实现：

- Hono HTTP 服务，默认端口 `3200`
- PostgreSQL + Prisma
- 独立 schema：`article_source_hub`
- `Source`、`Article`、`Tag`、`ArticleTag`、`CollectionRun`
- RSS collector
- WeChat collector
- 规则标签器
- DeepSeek 评分与 AI 标签
- seed 脚本
- 采集脚本
- 查询 API

默认接口：

```http
GET /health
GET /api/sources
POST /api/seed
POST /api/collect/run
GET /api/articles/search?keyword=OpenAI&since=24h&limit=20
GET /api/articles/by-tag?tag=OpenAI&since=24h&limit=20
GET /api/articles/by-theme?themeKey=ai&since=24h&limit=20
GET /api/articles/rated?sourceId=...&sortBy=assessedAt&limit=50
```

`/api/articles/rated` 是后台运维只读接口，用于查看已经完成 DeepSeek 评分的文章。它只返回 `assessmentStatus=success` 且总分、重要性、时效性、可读性和可信度分数齐全的文章；`sortBy` 支持 `assessedAt` 和 `publishedAt`。

当 `ARTICLE_HUB_API_KEY` 存在时，`/api/*` 接口需要：

```http
X-Article-Hub-Key: <key>
```

## 本地运行

```bash
cd article-source-hub
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run seed
npm run dev
```

常用命令：

```bash
npm run seed
npm run collect
npm run tag
npm run typecheck
```

健康检查：

```bash
curl http://127.0.0.1:3200/health
```

## 环境变量

```env
ARTICLE_HUB_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsyy_v2?schema=article_source_hub
PORT=3200
ARTICLE_HUB_API_KEY=replace-with-a-long-random-string
WECHAT_EXPORTER_BASE_URL=http://127.0.0.1:3100
WECHAT_EXPORTER_AUTH_KEY=your-wechat-exporter-key
DEEPSEEK_API_KEY=
DEEPSEEK_CHAT_COMPLETIONS_URL=https://api.deepseek.com/chat/completions
MIMO_API_KEY=
MIMO_CHAT_COMPLETIONS_URL=
ARTICLE_ASSESSMENT_MODEL=deepseek-v4-flash
ARTICLE_ASSESSMENT_CONCURRENCY=
ARTICLE_ASSESSMENT_RATE_LIMIT_RETRY_DELAY_MS=8000
ARTICLE_ASSESSMENT_FAILED_RETRY_DELAY_MS=1800000
```

建议把主项目的 `DATABASE_URL` 留给 NewsYY-v2，Article Source Hub 使用 `ARTICLE_HUB_DATABASE_URL` 指向自己的 schema。不要让 Article Source Hub 的 Prisma schema 直接操作主项目 `public` schema。

评分模型优先读取 `article-source-hub/config/model-config.json`，也可以由主项目 `/admin` 的“模型配置”保存后同步。默认是单评 `deepseek-v4-flash`；可切换为 DeepSeek 和 MiMo 的单评或双评。双评会分别获取四维评分并取平均；如果只有一个模型成功，会降级使用成功模型结果，并在 `assessmentModel` 中记录 `fallback:<model>`。

MiMo 参与评分时默认并发降为 1，避免更容易触发速率限制；也可以通过 `ARTICLE_ASSESSMENT_CONCURRENCY` 显式覆盖。遇到 `Too many requests`、`rate limit` 或 `429` 时，单篇文章会按 `ARTICLE_ASSESSMENT_RATE_LIMIT_RETRY_DELAY_MS` 做退避重试。最终仍失败的限速文章会保持 `assessmentStatus=failed`，下一次评分任务会在 `ARTICLE_ASSESSMENT_FAILED_RETRY_DELAY_MS` 后重新捞起，不需要手动改回 pending。

`.env` 只保存 API Key 和 OpenAI-compatible Chat Completions 接口地址，后台页面不编辑密钥。

## 数据模型

核心模型：

- `Source`：来源配置，包含类型、优先级、主页、配置 JSON 和最近采集状态。
- `Article`：规范化文章，包含原始标题、AI 编辑标题、URL、canonical URL、去重键、来源、发布时间、摘要、正文、原始 payload、AI 评分和主细主题。原始标题保存在 `title`，AI 编辑标题保存在 `aiTitle`，查询 API 的 `title` 优先返回 `aiTitle` 并用 `originalTitle` 保留原始标题。
- `Tag`：标签字典，包含名称、slug、类型和别名。
- `ArticleTag`：文章与标签关联，记录 method、confidence 和 reason。
- `CollectionRun`：每次采集任务状态，记录 fetched、inserted、updated、skipped、failed 等统计。

去重优先级：

1. URL 标准化后精确匹配。
2. canonical URL 匹配。
3. 同来源同标题同日期匹配。

微信文章建议使用去跟踪参数后的文章 URL 生成 `dedupeKey`。

## WeChat 侧车

微信公众号采集依赖私有 `wechat-article-exporter`：

```text
Article Source Hub -> http://127.0.0.1:3100 -> wechat-article-exporter
```

推荐只监听本机：

```bash
sudo docker run -d --restart always \
  --name wechat-article-exporter \
  -e NODE_TLS_REJECT_UNAUTHORIZED=0 \
  -p 127.0.0.1:3100:3000 \
  -v /opt/wechat-article-exporter/.data:/app/.data \
  ghcr.io/wechat-article/wechat-article-exporter:latest
```

本机调试远端服务时，用 SSH 或 FinalShell 做端口转发：

```text
本机 127.0.0.1:3100 -> 云服务器 127.0.0.1:3100
```

`WECHAT_EXPORTER_AUTH_KEY` 过期时，只应影响微信采集任务。NewsYY-v2 接入后仍要保留搜索 API fallback，不能因为微信侧车失效导致晨报整体不可用。

## 部署建议

生产环境建议拆成三个服务：

```text
NewsYY-v2                 127.0.0.1:3000 / 3001
Article Source Hub        127.0.0.1:3200
wechat-article-exporter   127.0.0.1:3100
PostgreSQL                127.0.0.1:5432
```

只对公网暴露 NewsYY-v2。Article Source Hub、wechat-article-exporter 和 PostgreSQL 默认不对公网开放。

推荐任务时间：

```text
04:30 检查外部凭证
05:00 采集 RSS
05:10 采集微信公众号
05:40 DeepSeek 评分与规则/AI 标签
06:00 NewsYY-v2 生成日报
```

生产环境建议采集和发送拆开：

```bash
npm run collect:sources
```

这个脚本只请求 `ARTICLE_SOURCE_HUB_BASE_URL/api/collect/run`，等待 Hub 完成采集、去重、评分和打标，不会发送邮件，适合作为每天北京时间 05:00 的 cron 任务。

如果希望用一个 NewsYY-v2 命令串起采集和发送做手动联调，可以使用：

```bash
npm run send:with-collect
```

这个脚本会先请求 `ARTICLE_SOURCE_HUB_BASE_URL/api/collect/run`，等待 Hub 完成采集、去重、评分和打标，再执行现有 `send:scheduled` 流程。它要求 Article Source Hub 服务已经在 `3200` 或配置的地址运行。由于它会继续进入发信判断，不建议作为生产 cron 主入口。

来源运营配置可以在 NewsYY-v2 的 `config/source-config.json` 维护，也可以在 `/admin` 页面编辑。保存时主后端会请求 Article Source Hub 的 `/api/source-config`，把公众号账号同步为 WeChat Source，把关键词同步为规则标签；定向网址只在 NewsYY-v2 搜索阶段使用，不写入 Hub。

`/admin` 也可以通过主后端代理查看 Article Source Hub 中已评分文章的总分和维度分，并按来源、评分时间或发布时间筛选排序。这个入口不提供修改评分能力。

至少备份：

- PostgreSQL 数据库。
- `wechat-article-exporter` 的 `.data` 目录。
- 来源配置。
- 标签字典。

## 与 NewsYY-v2 的接入方式

NewsYY-v2 后续可增加：

```env
ARTICLE_SOURCE_HUB_BASE_URL=http://127.0.0.1:3200
ARTICLE_SOURCE_HUB_API_KEY=replace-with-a-long-random-string
SEARCH_PROVIDER=hybrid
ARTICLE_SOURCE_HUB_MIN_RESULTS=3
```

生成流程：

```text
用户细主题
  -> 请求 Article Source Hub /api/articles/by-theme
  -> 如果最近 24 小时内素材足够，直接交给晨报生成
  -> 如果某个主题素材不足，再调用智谱搜索补充
  -> 统一去重和排序：原始分 70% + 用户喜好分 30%，tag 命中排除词时扣 30 分
  -> 按摘要型 2 条、标准型 4 条、深度型 8 条选出每个主题素材
  -> DeepSeek 按主题逐条总结已选素材，再生成全文标题、开场摘要和今日重点
```

当前主应用支持：

- `SEARCH_PROVIDER=article-source-hub`：只使用已入库文章，适合验证公众号/RSS 入库质量。
- `SEARCH_PROVIDER=hybrid`：优先使用已入库文章；某个细主题最近 24 小时内素材不足时，如果配置了 `ZHIPU_API_KEY`，自动用智谱补充。
- `ARTICLE_SOURCE_HUB_API_KEY` 会作为 `X-Article-Hub-Key` 发送给 Article Source Hub；如果 Hub 未配置 API key，可以留空。

主应用当前按 `themeKey` 请求素材。用户选择 `football` 时只查足球，用户选择 `basketball` 时不混入足球；`general_sports` 只用于无法归入具体体育项目的综合体育内容。

用户界面不需要展示“智谱 / 公众号 / RSS”这种技术差异，只展示文章来源名和链接。

## 已验证经验

- 同库多项目必须用独立 schema 隔离。Article Source Hub 当前使用 `article_source_hub`，避免 `db push` 误删 NewsYY-v2 的 `public` 表。
- Prisma URL 里的 `schema=` 不一定足够，schema 文件里也需要 `schemas = ["article_source_hub"]` 和模型级 `@@schema("article_source_hub")`。
- `wechat-article-exporter` 返回文章列表时实际字段可能是 `articles`，不要只按直觉兼容 `list` 或 `items`。
- PowerShell JSON 显示乱码不代表 API 返回乱码，必要时用 Node fetch 或浏览器交叉验证。
- `127.0.0.1` 永远是当前机器；云服务器本机端口需要 SSH/FinalShell 隧道转发到本机。

## 后续路线

优先级最高：

1. 把 Article Source Hub 接入 NewsYY-v2 的搜索 provider。
2. 文章不足时继续回退智谱搜索。
3. 增加来源可信度和新鲜度排序。
4. 增加采集任务告警。

暂缓：

- 完整管理后台。
- 复杂 AI 标签。
- 向量搜索。
- 全网网页爬虫。
- 多租户权限。
