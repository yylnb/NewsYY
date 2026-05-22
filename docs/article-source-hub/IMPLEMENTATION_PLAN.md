# Article Source Hub 实施路线

## 总体策略

不要一开始就做完整平台。推荐从“能稳定采集微信公众号和官网 RSS，并能被 NewsYY-v2 查询”开始。

最小可用版本应该做到：

```text
配置来源
  ↓
每天采集文章
  ↓
入库去重
  ↓
基础关键词打标
  ↓
提供查询 API
```

## Phase 0：项目初始化

目标：创建独立项目骨架。

推荐技术栈：

- Node.js 22+
- TypeScript
- PostgreSQL
- Prisma
- Fastify 或 Hono
- Docker Compose
- pnpm 或 npm

目录建议：

```text
article-source-hub/
├─ src/
│  ├─ collectors/
│  ├─ normalizers/
│  ├─ taggers/
│  ├─ services/
│  ├─ api/
│  ├─ jobs/
│  └─ config/
├─ prisma/
├─ scripts/
├─ docs/
├─ docker-compose.yml
├─ package.json
└─ README.md
```

Phase 0 交付物：

- 项目能启动
- 数据库能迁移
- 健康检查接口可用

```http
GET /health
```

## Phase 1：来源管理

目标：能维护来源列表。

先不做复杂管理后台，只需要 seed 脚本或 JSON 配置。

示例配置：

```json
[
  {
    "name": "OpenAI News",
    "type": "rss",
    "priority": 100,
    "config": {
      "feedUrl": "https://openai.com/news/rss.xml"
    }
  },
  {
    "name": "央视新闻",
    "type": "wechat",
    "priority": 80,
    "config": {
      "accountName": "央视新闻",
      "fakeid": "MTI0MDU3NDYwMQ==",
      "fetchBody": false
    }
  }
]
```

Phase 1 交付物：

- `Source` 表
- seed 来源脚本
- `GET /api/sources`
- `POST /api/sources`
- `PATCH /api/sources/:id`

## Phase 2：微信公众号采集器

目标：通过私有部署的 wechat-article-exporter 拉取指定公众号最新文章。

环境变量：

```env
WECHAT_EXPORTER_BASE_URL=http://127.0.0.1:3100
WECHAT_EXPORTER_AUTH_KEY=xxx
```

采集流程：

```text
读取 Source.config.fakeid
  ↓
调用 /api/public/v1/article
  ↓
拿到最近文章列表
  ↓
转换成 RawArticleCandidate
  ↓
规范化
  ↓
入库
```

如果没有 fakeid：

```text
读取 Source.config.accountName
  ↓
调用 /api/public/v1/account
  ↓
选择匹配公众号
  ↓
保存 fakeid
```

Phase 2 交付物：

- `wechatCollector`
- `scripts/collect-wechat.ts`
- 能采集一个公众号最近 20 篇文章
- 能记录 `CollectionRun`

先不要强制下载正文。第一版只保存文章列表中的标题、链接、发布时间和摘要。

## Phase 3：RSS 采集器

目标：支持官网和媒体 RSS。

RSS 对 OpenAI、Anthropic、Google、NASA 等官网很有价值，也比网页抓取稳定。

Phase 3 交付物：

- `rssCollector`
- 支持 RSS 和 Atom
- 支持 ETag 和 Last-Modified，可选
- 能采集 OpenAI RSS 并入库

## Phase 4：规范化和去重

目标：让不同采集器产出的文章进入统一模型。

实现函数：

```ts
normalizeArticle(candidate: RawArticleCandidate): NormalizedArticle
createDedupeKey(article: NormalizedArticle): string
```

去重规则：

1. URL 标准化后精确匹配
2. canonical URL 匹配
3. 同来源同标题同日期匹配

Phase 4 交付物：

- 重复文章不会重复入库
- 已存在文章可以更新摘要或正文
- `CollectionRun` 统计 inserted、updated、skipped

## Phase 5：基础标签系统

目标：根据关键词字典给文章打标签。

先做规则，不急着上 AI。

标签配置示例：

```json
[
  {
    "name": "OpenAI",
    "aliases": ["OpenAI", "ChatGPT", "Sora", "GPT-5"]
  },
  {
    "name": "NVIDIA",
    "aliases": ["NVIDIA", "英伟达", "CUDA", "Blackwell"]
  }
]
```

规则：

```text
标题命中 alias -> confidence 1.0
摘要命中 alias -> confidence 0.8
正文命中 alias -> confidence 0.6
```

Phase 5 交付物：

- `Tag` 表
- `ArticleTag` 表
- `ruleTagger`
- `scripts/tag-articles.ts`

## Phase 6：查询 API

目标：让 NewsYY-v2 可以查文章。

接口示例：

```http
GET /api/articles/search?keyword=OpenAI&since=24h&limit=20
```

返回：

```json
{
  "items": [
    {
      "title": "OpenAI 发布...",
      "url": "https://...",
      "sourceName": "机器之心",
      "sourceType": "wechat",
      "publishedAt": "2026-05-20T01:00:00.000Z",
      "summary": "...",
      "tags": ["OpenAI", "Sora"]
    }
  ]
}
```

Phase 6 交付物：

- `GET /api/articles/search`
- `GET /api/articles/by-tag`
- 支持 since、limit、sourceType
- 返回结构能直接映射到 NewsYY-v2 的 `SearchResult`

## Phase 7：接入 NewsYY-v2

目标：NewsYY-v2 不区分来源，只消费 Article Source Hub 的结果。

NewsYY-v2 增加环境变量：

```env
ARTICLE_SOURCE_HUB_BASE_URL=http://127.0.0.1:3200
ARTICLE_SOURCE_HUB_API_KEY=xxx
```

日报生成时：

```text
用户关键词
  ↓
查 Article Source Hub
  ↓
如果文章足够，直接生成
  ↓
如果不足，用智谱搜索补充
  ↓
统一去重
```

Phase 7 交付物：

- NewsYY-v2 新增 provider
- 不改变用户界面
- 智谱搜索作为 fallback

## Phase 8：AI 标签

目标：提升标签质量。

AI 输入：

```text
标题
来源
发布时间
摘要
正文前若干字符
候选标签列表
```

AI 输出：

```json
{
  "tags": [
    {
      "name": "OpenAI",
      "confidence": 0.95,
      "reason": "文章讨论 OpenAI 新产品发布"
    }
  ]
}
```

注意：

- AI 只能从已有标签中选择，第一版不要让它自由创造大量标签。
- 保存 reason，方便排查。
- 对高优先级来源和未命中文章优先做 AI 标签，控制成本。

## Phase 9：管理后台

目标：让非技术用户能维护来源和标签。

后台页面：

- 来源列表
- 采集运行记录
- 文章列表
- 标签列表
- 单篇文章标签编辑
- wechat auth key 状态

这一步可以晚做，先用配置文件和脚本足够。

## MVP 推荐顺序

最现实的第一版：

1. 独立项目骨架
2. PostgreSQL + Prisma
3. Source / Article / Tag / ArticleTag / CollectionRun
4. 微信公众号 collector
5. RSS collector
6. 规则标签
7. 查询 API
8. NewsYY-v2 调用查询 API

不要一开始做：

- 完整后台
- 复杂 AI 标签
- 向量搜索
- 全网网页爬虫
- 多租户权限

先把“每天从可信来源收文章，按关键词查到文章”跑通。

