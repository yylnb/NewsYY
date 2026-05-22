# NewsYY-v2 与 Article Source Hub 连通说明

## 服务边界

当前采用同仓库、独立子项目的方式：

```text
NewsYY-v2/
├─ app/
├─ lib/
├─ article-source-hub/
└─ docs/article-source-hub/
```

`NewsYY-v2` 继续负责用户偏好、晨报生成、邮件发送和历史记录。`article-source-hub` 负责文章来源采集、去重、打标签和检索 API。

## 端口规划

本地和 Ubuntu 生产环境建议保持一致：

```text
NewsYY-v2 frontend          127.0.0.1:3000
NewsYY-v2 backend           127.0.0.1:3001
Article Source Hub          127.0.0.1:3200
wechat-article-exporter     127.0.0.1:3100
```

生产环境只需要对公网暴露 NewsYY-v2。Article Source Hub 和 wechat-article-exporter 默认只监听本机。

## Article Source Hub 启动

```bash
cd article-source-hub
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run seed
npm run dev
```

健康检查：

```bash
curl http://127.0.0.1:3200/health
```

## 环境变量

Article Source Hub：

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/article_source_hub?schema=public
ARTICLE_HUB_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/newsyy_v2?schema=article_source_hub
PORT=3200
ARTICLE_HUB_API_KEY=replace-with-a-long-random-string
WECHAT_EXPORTER_BASE_URL=http://127.0.0.1:3100
WECHAT_EXPORTER_AUTH_KEY=your-wechat-exporter-key
```

建议把 `DATABASE_URL` 继续留给 NewsYY-v2 主项目，Article Source Hub 使用 `ARTICLE_HUB_DATABASE_URL` 单独指向自己的 schema。这样两套 Prisma 模型不会互相影响。

NewsYY-v2 后续接入时增加：

```env
ARTICLE_SOURCE_HUB_BASE_URL=http://127.0.0.1:3200
ARTICLE_SOURCE_HUB_API_KEY=replace-with-a-long-random-string
```

`ARTICLE_SOURCE_HUB_API_KEY` 必须和 Article Source Hub 的 `ARTICLE_HUB_API_KEY` 一致。

## 采集与查询

初始化默认来源和标签：

```bash
npm run seed
```

手动采集所有启用来源：

```bash
npm run collect
```

查询文章：

```bash
curl 'http://127.0.0.1:3200/api/articles/search?keyword=OpenAI&since=24h&limit=20' \
  -H 'X-Article-Hub-Key: replace-with-a-long-random-string'
```

返回字段可以直接映射到 NewsYY-v2 当前 `SearchResult`：

```json
{
  "title": "文章标题",
  "url": "https://...",
  "snippet": "摘要",
  "sourceName": "来源名称",
  "publishedAt": "2026-05-20T00:00:00.000Z",
  "provider": "article-source-hub",
  "sourceDomain": "example.com",
  "sourceType": "rss",
  "tags": ["OpenAI"]
}
```

## wechat-article-exporter 侧车

Article Source Hub 不直接处理微信公众号登录态。它只调用本机的 `wechat-article-exporter`：

```text
Article Source Hub -> http://127.0.0.1:3100 -> WeChat article exporter
```

如果 `WECHAT_EXPORTER_AUTH_KEY` 过期，微信公众号采集任务会失败并写入 `CollectionRun`，但已有文章查询仍然可用。NewsYY-v2 接入后应继续保留智谱搜索作为 fallback。

## NewsYY-v2 后续接入方式

后续在 NewsYY-v2 中新增一个 provider：

```text
用户关键词
  ↓
请求 Article Source Hub /api/articles/search
  ↓
如果文章数量足够，直接交给晨报生成
  ↓
如果不足，再调用智谱搜索补充
  ↓
统一去重后生成晨报
```

用户界面不需要区分来源类型。公众号、官网 RSS 和搜索 API 的差异只体现在 `sourceName` 和 `sourceUrl`。
