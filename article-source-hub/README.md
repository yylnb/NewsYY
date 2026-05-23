# Article Source Hub

Article Source Hub is a standalone article collection and tagging service kept inside the NewsYY-v2 workspace for now. It collects trusted sources such as RSS feeds and WeChat public accounts, deduplicates articles into a local database, tags them by keyword, and exposes a simple HTTP API for NewsYY-v2.

The detailed design, deployment notes, data model, and integration plan have been consolidated into [../docs/article-source-hub/REFERENCE.md](../docs/article-source-hub/REFERENCE.md).

## Development

```bash
cd article-source-hub
cp .env.example .env
npm install
npm run db:generate
npm run db:push
npm run seed
npm run dev
```

Default service URL:

```text
http://127.0.0.1:3200
```

Useful commands:

```bash
npm run seed
npm run collect
npm run tag
npm run typecheck
```

## API

```http
GET /health
GET /api/sources
POST /api/seed
POST /api/collect/run
GET /api/articles/search?keyword=OpenAI&since=24h&limit=20
GET /api/articles/by-tag?tag=OpenAI&since=24h&limit=20
```

When `ARTICLE_HUB_API_KEY` is set, `/api/*` endpoints require:

```http
X-Article-Hub-Key: <key>
```

By default the service uses the `article_source_hub` schema in the same PostgreSQL database as NewsYY-v2. You can also point `ARTICLE_HUB_DATABASE_URL` at a separate database if you prefer a fully isolated deployment.

## WeChat Sidecar

WeChat collection expects a private `wechat-article-exporter` instance:

```env
WECHAT_EXPORTER_BASE_URL=http://127.0.0.1:3100
WECHAT_EXPORTER_AUTH_KEY=your-auth-key
```

The first version only collects article list metadata. Full body download can be enabled later when the private proxy node is stable.

## Boundary

Article Source Hub only provides article candidates. NewsYY-v2 remains responsible for user preferences, brief generation, email sending, history, and the admin console.
