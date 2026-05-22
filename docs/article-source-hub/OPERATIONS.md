# Article Source Hub 部署与运维

## 推荐部署形态

生产环境建议拆成三个服务：

```text
NewsYY-v2
Article Source Hub
wechat-article-exporter
```

部署在同一台 Ubuntu 24 服务器时，可以这样规划端口：

```text
NewsYY-v2                 127.0.0.1:3000
Article Source Hub        127.0.0.1:3200
wechat-article-exporter   127.0.0.1:3100
PostgreSQL                127.0.0.1:5432
```

对公网只暴露 NewsYY-v2。Article Source Hub 和 wechat-article-exporter 都只监听本机，由 Nginx、Caddy 或内网调用。

## wechat-article-exporter

wechat-article-exporter 是微信公众号来源的侧车服务。

它负责：

- 登录公众号后台
- 搜索目标公众号
- 获取公众号 fakeid
- 拉取文章列表
- 下载文章正文

它不应该暴露给公网用户。

推荐 Docker 启动：

```bash
sudo docker run -d --restart always \
  --name wechat-article-exporter \
  -e NODE_TLS_REJECT_UNAUTHORIZED=0 \
  -p 127.0.0.1:3100:3000 \
  -v /opt/wechat-article-exporter/.data:/app/.data \
  ghcr.io/wechat-article/wechat-article-exporter:latest
```

本地浏览器访问后台时，使用 SSH 隧道：

```bash
ssh -L 3100:127.0.0.1:3100 ubuntu@server-ip
```

然后打开：

```text
http://127.0.0.1:3100
```

如果使用 FinalShell，则配置本地端口转发：

```text
监听地址：127.0.0.1
监听端口：3100
目标地址：127.0.0.1
目标端口：3100
```

## 微信 auth key 运维

wechat-article-exporter 的 `X-Auth-Key` 和登录态有关，有有效期。

运维要求：

1. Article Source Hub 定时验证 key 是否有效。
2. key 失效时不要让日报生成直接失败。
3. key 失效只应该影响微信公众号采集任务。
4. 管理后台或运维脚本应该提示重新扫码登录。
5. 生产环境不要把 key 明文写进 Git。

建议增加每日检查：

```text
每天 04:30 检查 wechat auth key
每天 05:00 采集微信文章
每天 06:00 生成日报
```

如果 04:30 发现 key 失效：

```text
记录告警
跳过微信采集
日报使用已有文章库 + 搜索 API fallback
```

## 私有代理节点

如果需要下载微信公众号正文和图片，可能需要私有代理节点。

推荐使用 Cloudflare Workers 部署代理节点。

注意事项：

- 公共代理通常只适合官网演示、localhost 或开发环境。
- 私有部署如果绑定自己的域名，应配置自己的代理节点。
- 代理节点不要公开传播。
- 可以在 Cloudflare 上配置 Referer 或访问规则限制来源。

第一版 Article Source Hub 可以先不依赖正文下载，只抓文章列表。这样可以降低代理节点复杂度。

后续需要更高质量摘要时，再开启正文下载。

## 定时任务

推荐采集计划：

```text
04:30 检查外部凭证
05:00 采集 RSS
05:10 采集微信公众号
05:30 去重和规范化
05:40 规则打标
05:50 AI 打标，可选
06:00 NewsYY-v2 生成日报
```

采集任务应该支持：

- 单来源采集
- 全部来源采集
- 失败重试
- 超时控制
- 并发限制
- 运行记录

微信公众号采集建议并发低一些，避免触发限制。

## Docker Compose 草案

独立项目可以提供 `docker-compose.yml`：

```yaml
services:
  article-source-hub:
    build: .
    restart: always
    env_file:
      - .env
    ports:
      - "127.0.0.1:3200:3200"
    depends_on:
      - postgres

  postgres:
    image: postgres:16
    restart: always
    environment:
      POSTGRES_USER: articlehub
      POSTGRES_PASSWORD: articlehub_password
      POSTGRES_DB: articlehub
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

wechat-article-exporter 可以单独部署，不一定放进同一个 compose。原因是它有独立登录态和数据目录，独立维护更清晰。

## 环境变量建议

```env
DATABASE_URL=postgresql://articlehub:password@127.0.0.1:5432/articlehub
PORT=3200

WECHAT_EXPORTER_BASE_URL=http://127.0.0.1:3100
WECHAT_EXPORTER_AUTH_KEY=xxx

SEARCH_PROVIDER=zhipu
ZHIPU_API_KEY=xxx

AI_TAGGER_PROVIDER=deepseek
DEEPSEEK_API_KEY=xxx

ARTICLE_HUB_API_KEY=xxx
```

## 告警

至少需要记录以下错误：

- 微信 auth key 失效
- wechat-article-exporter 不可访问
- 某个来源连续采集失败
- 文章入库异常
- 标签任务异常
- 数据库连接失败
- 最近 24 小时某类关键词无文章

第一版可以先写日志，后续接邮件、飞书、Telegram 或 Slack。

## 备份

必须备份：

- PostgreSQL 数据库
- wechat-article-exporter `.data` 目录
- 来源配置
- 标签字典

建议每日备份数据库：

```bash
pg_dump "$DATABASE_URL" > backup-$(date +%F).sql
```

备份不应该包含明文 API key。

## 安全边界

### 不对公网暴露

以下服务默认不对公网暴露：

- Article Source Hub API
- wechat-article-exporter
- PostgreSQL

如果 Article Source Hub 必须被其他机器访问，应加 API key 或内网安全组限制。

### 密钥管理

不能提交到 Git：

- `WECHAT_EXPORTER_AUTH_KEY`
- `ZHIPU_API_KEY`
- `DEEPSEEK_API_KEY`
- 数据库密码

### 微信登录态

wechat-article-exporter 的 `.data` 目录包含登录态相关数据，应视为敏感数据。

## 失败降级

日报系统不应该因为微信采集失败而完全不可用。

推荐降级顺序：

```text
本地文章库最近 24 小时文章
  ↓ 不足
本地文章库最近 72 小时文章
  ↓ 不足
搜索 API 实时补充
  ↓ 不足
生成“今日暂无足够来源”的失败记录
```

这样即使微信 auth key 过期，系统也不会直接崩掉。

