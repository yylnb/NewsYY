# Article Source Hub 数据模型

## 数据库选择

推荐使用 PostgreSQL。

原因：

- 适合结构化文章数据
- 支持 JSON 字段保存来源原始数据
- 支持全文索引
- 方便与 Prisma、Node.js、Next.js 生态集成
- 后续可以增加 pgvector 做语义检索

## 核心表

### Source

保存来源配置。

```prisma
model Source {
  id              String   @id @default(cuid())
  name            String
  type            String
  enabled         Boolean  @default(true)
  priority        Int      @default(50)
  homepageUrl     String?
  configJson      Json?
  lastCollectedAt DateTime?
  lastSuccessAt   DateTime?
  lastErrorAt     DateTime?
  lastErrorMessage String? @db.Text
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  articles        Article[]
  runs            CollectionRun[]

  @@index([type])
  @@index([enabled])
}
```

`type` 建议取值：

```text
rss
website
wechat
search_api
manual
```

微信公众号来源的 `configJson` 示例：

```json
{
  "accountName": "机器之心",
  "fakeid": "xxx",
  "fetchBody": true,
  "maxPagesPerRun": 2
}
```

RSS 来源的 `configJson` 示例：

```json
{
  "feedUrl": "https://openai.com/news/rss.xml"
}
```

### Article

保存规范化后的文章。

```prisma
model Article {
  id              String   @id @default(cuid())
  sourceId        String
  source          Source   @relation(fields: [sourceId], references: [id], onDelete: Cascade)

  title           String
  url             String
  canonicalUrl    String?
  dedupeKey       String   @unique

  sourceName      String
  sourceType      String
  author          String?
  publishedAt     DateTime?
  collectedAt     DateTime @default(now())

  summary         String?  @db.Text
  contentText     String?  @db.Text
  contentMarkdown String?  @db.Text
  language        String?

  freshnessStatus String   @default("unknown")
  qualityScore    Float?
  rawPayloadJson  Json?

  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  tags            ArticleTag[]

  @@index([sourceId])
  @@index([publishedAt])
  @@index([collectedAt])
  @@index([sourceType])
}
```

`dedupeKey` 可以基于 canonical URL 或标题指纹生成。

### Tag

保存标签字典。

```prisma
model Tag {
  id          String   @id @default(cuid())
  name        String   @unique
  slug        String   @unique
  type        String   @default("keyword")
  aliasesJson Json?
  enabled     Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  articles    ArticleTag[]

  @@index([type])
  @@index([enabled])
}
```

`type` 建议取值：

```text
keyword
topic
entity
company
person
region
product
```

示例：

```json
{
  "name": "OpenAI",
  "slug": "openai",
  "type": "company",
  "aliases": ["ChatGPT", "Sora", "GPT"]
}
```

### ArticleTag

文章和标签的关联表。

```prisma
model ArticleTag {
  id          String   @id @default(cuid())
  articleId   String
  article     Article  @relation(fields: [articleId], references: [id], onDelete: Cascade)
  tagId       String
  tag         Tag      @relation(fields: [tagId], references: [id], onDelete: Cascade)

  method      String
  confidence  Float    @default(1)
  reason      String?  @db.Text
  createdAt   DateTime @default(now())

  @@unique([articleId, tagId, method])
  @@index([tagId])
  @@index([method])
  @@index([confidence])
}
```

`method` 建议取值：

```text
rule
ai
manual
source_hint
```

同一篇文章可以通过规则和 AI 同时命中同一标签。查询时可以合并置信度。

### CollectionRun

保存每次采集任务状态。

```prisma
model CollectionRun {
  id              String   @id @default(cuid())
  sourceId        String?
  source          Source?  @relation(fields: [sourceId], references: [id], onDelete: SetNull)

  status          String   @default("pending")
  startedAt       DateTime @default(now())
  finishedAt      DateTime?

  requestedCount  Int      @default(0)
  fetchedCount    Int      @default(0)
  insertedCount   Int      @default(0)
  updatedCount    Int      @default(0)
  skippedCount    Int      @default(0)
  failedCount     Int      @default(0)

  errorCode       String?
  errorMessage    String?  @db.Text
  metaJson        Json?

  createdAt       DateTime @default(now())

  @@index([sourceId])
  @@index([status])
  @@index([startedAt])
}
```

`status` 建议取值：

```text
pending
running
success
partial_success
failed
```

### Credential

保存外部服务凭证。生产环境中更推荐只保存引用，不直接保存明文密钥。

```prisma
model Credential {
  id          String   @id @default(cuid())
  provider    String
  name        String
  status      String   @default("active")
  expiresAt   DateTime?
  metaJson    Json?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([provider])
  @@index([status])
  @@index([expiresAt])
}
```

对于 wechat-article-exporter，应该记录：

- base URL
- auth key 是否有效
- 过期时间
- 最近验证时间

如果保存真实 `X-Auth-Key`，必须加密，不能明文入库。

## 查询模型

晨报系统最常用查询：

```sql
SELECT a.*
FROM Article a
JOIN ArticleTag at ON at.articleId = a.id
JOIN Tag t ON t.id = at.tagId
WHERE t.slug = 'openai'
  AND a.publishedAt >= now() - interval '24 hours'
ORDER BY at.confidence DESC, a.publishedAt DESC
LIMIT 20;
```

如果文章来源发布时间不可靠，可以用：

```text
publishedAt 优先
collectedAt 兜底
```

## 去重字段建议

URL 型文章：

```text
dedupeKey = sha256(normalizedCanonicalUrl)
```

微信文章：

```text
dedupeKey = sha256(mpArticleUrlWithoutTrackingParams)
```

如果 URL 不稳定：

```text
dedupeKey = sha256(sourceId + normalizedTitle + publishedDate)
```

## 后续可扩展字段

后续可以增加：

- embedding 向量
- 文章重要性评分
- 事实实体抽取
- 事件聚类 ID
- 原文截图
- 版权和转载状态
- 人工审核状态

