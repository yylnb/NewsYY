# Article Source Hub 本轮对话总结

## 背景

最初的问题是：如何稳定抓取某一个微信公众号下的所有文章，并把它用于 NewsYY-v2 的晨报生成。

我们调研并验证了 `wechat-article/wechat-article-exporter`。它不是传统网页爬虫，而是利用微信公众号后台“搜索其他公众号文章”的能力获取目标公众号历史文章列表，再通过下载接口获取文章正文或导出格式。

最终判断是：这个工具可以用于 NewsYY-v2，但不应该直接塞进主项目的晨报生成链路。更稳妥的方式是把它作为一个侧车服务，由一个独立的 Article Source Hub 项目调用。

## 核心产品判断

用户界面不应该区分“智谱搜索结果”“微信公众号结果”“官网 RSS 结果”。用户只关心关键词，例如 `OpenAI`，系统内部应该统一返回相关文章。

因此我们确定了新的架构方向：

```text
可信来源列表
  -> 每天定时采集文章
  -> 文章入库
  -> 去重
  -> 按关键词/来源/主题打标签
  -> NewsYY-v2 查询文章池
  -> 不足时再用智谱搜索补充
```

这个方向避免了“每个关键词临时去每个公众号搜索”的混乱，也避免把微信登录态放进晨报实时生成链路里。

## 部署与服务边界

确定的服务边界是：

```text
NewsYY-v2
  负责用户偏好、晨报生成、邮件发送、历史记录

Article Source Hub
  负责来源采集、文章入库、去重、打标签、查询 API

wechat-article-exporter
  负责微信公众号后台登录、公众号搜索、文章列表拉取
```

本地和 Ubuntu 服务器建议端口：

```text
NewsYY-v2 frontend          127.0.0.1:3000
NewsYY-v2 backend           127.0.0.1:3001
Article Source Hub          127.0.0.1:3200
wechat-article-exporter     127.0.0.1:3100
```

## 已完成实现

已经在仓库内新增独立子项目：

```text
article-source-hub/
```

它采用 monorepo 风格放在 NewsYY-v2 仓库内，方便 Codex 同时理解两个项目；但它有独立的 `package.json`、`tsconfig.json`、Prisma schema 和服务入口，未来可以整体拆出去开源。

已实现能力：

- Hono HTTP 服务，默认端口 `3200`
- `GET /health`
- `GET /api/sources`
- `POST /api/seed`
- `POST /api/collect/run`
- `GET /api/articles/search`
- `GET /api/articles/by-tag`
- PostgreSQL + Prisma 数据模型
- `Source`、`Article`、`Tag`、`ArticleTag`、`CollectionRun`
- RSS collector
- WeChat collector
- 基础规则打标
- 默认 seed 来源：
  - `OpenAI News`
  - `央视新闻`
- 默认 seed 标签：
  - `OpenAI`
  - `NVIDIA`
  - `央视新闻`

## 数据库隔离

一开始 Article Source Hub 复用了主项目 `DATABASE_URL`，但直接对 `public` schema 做 `prisma db push` 会试图删除 NewsYY-v2 的主表，这是严重风险。

最终修正为：

```text
同一个 PostgreSQL database
不同 schema
```

Article Source Hub 使用：

```text
schema=article_source_hub
```

并在 Prisma schema 中显式使用：

```prisma
schemas = ["article_source_hub"]
@@schema("article_source_hub")
```

这样可以和 NewsYY-v2 的 `User`、`SendRecord` 等主表隔离。

## 微信公众号链路验证

通过 FinalShell 端口转发：

```text
本机 127.0.0.1:3100
  -> 云服务器 127.0.0.1:3100
  -> wechat-article-exporter
```

之后本地 `article-source-hub` 成功调用 exporter 并采集 `央视新闻` 文章。

实际验证结果：

```text
央视新闻 fetchedCount: 22
insertedCount: 22
```

重复采集验证：

```text
insertedCount: 0
updatedCount: 22
```

说明去重键生效，不会重复插入同一批文章。

## 当前状态

Article Source Hub 已经能从微信公众号侧车服务采集文章、入库、打标签并通过搜索 API 返回。

当前仍未解决的是 `OpenAI News` RSS 在本机环境下访问失败，因为当前网络环境无法连接 `openai.com`。这不是代码问题，后续可以在云服务器环境或可访问外网的网络环境中继续验证 RSS collector。

## 后续建议

下一步不是继续扩张功能，而是把 Article Source Hub 接入 NewsYY-v2 的搜索 provider：

```text
NewsYY-v2 用户关键词
  -> Article Source Hub /api/articles/search
  -> 如果文章数量不足，再调用智谱搜索
  -> 统一去重
  -> 交给 DeepSeek 生成晨报
```

NewsYY-v2 需要新增环境变量：

```env
ARTICLE_SOURCE_HUB_BASE_URL=http://127.0.0.1:3200
ARTICLE_SOURCE_HUB_API_KEY=...
```

用户界面保持不变，不展示“智谱/公众号/RSS”这种技术来源差异，只展示文章本身的 `sourceName` 和链接。

