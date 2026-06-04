# CHAT-13: Ubuntu 腾讯云部署与定时任务接入

## 时间

2026-06-04

## 本轮目标

把 NewsYY-v2 部署到腾讯云 Ubuntu Linux 服务器，并确认公网访问、注册登录、主后端、Article Source Hub、PM2 和 cron 定时任务都能工作。

## 部署结果

项目已在云端运行，公网入口为：

```text
http://81.71.xx.xx
```

用户已通过公网地址打开网站并成功注册，说明前端和主后端链路可用。

当前生产拓扑：

```text
Nginx 80/443
  -> /             转发到 127.0.0.1:3000，Next.js 前端
  -> /api-backend/ 转发到 127.0.0.1:3001，独立主后端

本机内部服务
  -> 127.0.0.1:3200，Article Source Hub
  -> PostgreSQL newsyy_v2
```

外部浏览器访问后端时使用 `/api-backend/api/...`，例如 `/api-backend/api/admin/overview`。服务器内部排查时仍使用 `http://127.0.0.1:3001/api/...`。

## 已完成配置

- Ubuntu 基础环境：
  - Node.js 22
  - npm 10.x
  - PostgreSQL
  - Nginx
  - PM2
- PostgreSQL：
  - 主数据库 `newsyy_v2`
  - 主项目使用 `public` schema
  - Article Source Hub 使用 `article_source_hub` schema
- PM2 常驻服务：
  - `newsyy-frontend`
  - `newsyy-backend`
  - `article-source-hub`
- Nginx：
  - `/` 转发前端
  - `/api-backend/` 转发主后端
- cron：
  - 每天北京时间 05:00 执行 `npm run collect:sources`
  - 每 5 分钟执行 `npm run send:scheduled`

## 本轮排障

### NodeSource 安装命令拼接错误

最初把 NodeSource 初始化脚本和 `apt install` 拼在 `bash -` 后面，导致 `/usr/bin/apt: cannot execute binary file`。修正为：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
```

### npm 全局升级权限问题

普通用户执行 `npm install -g npm@11.12.1` 报 `EACCES`。当前 Node 22 自带的 npm 10.9.7 足够部署，不需要升级 npm。全局安装 PM2 使用 `sudo npm install -g pm2`，项目内安装依赖仍用普通用户执行 `npm ci`。

### Article Hub 鉴权失败

同步 `config/source-config.json` 到 Article Source Hub 时返回：

```json
{"ok":false,"error":"UNAUTHORIZED"}
```

根因是 `.env` 写成了带空格的形式，shell 提取和 Node `--env-file` 读取不稳定：

```env
ARTICLE_SOURCE_HUB_API_KEY = xxx
ARTICLE_HUB_API_KEY = xxx
```

修正为无空格：

```env
ARTICLE_SOURCE_HUB_API_KEY=xxx
ARTICLE_HUB_API_KEY=xxx
```

并重启 `article-source-hub` 后，同步成功：

```json
{"ok":true,"wechatSourcesUpserted":42,"websiteSourcesUpserted":4}
```

### Article Source Hub 没有源导致采集为空

首次执行 `npm run collect:sources` 返回：

```json
{
  "ok": true,
  "runs": []
}
```

这不是进程错误，而是 Article Hub 数据库里还没有 enabled source。同步 `config/source-config.json` 后，采集任务才有来源可跑。

### 智谱余额不足导致兜底搜索失败

`send:scheduled` 在素材库不足时回退智谱搜索，但智谱返回余额不足：

```text
余额不足或无可用资源包,请充值。
素材检索失败：最近 24 小时没有可用素材，已停止生成。
```

这说明自动发送链路本身执行到了搜索阶段，失败原因是本地素材不足并且外部兜底不可用。生产上要么保证 Article Source Hub 每天采集成功，要么补足智谱余额。

### PM2 重复进程

部署过程中出现两个 `newsyy-frontend` 和两个 `newsyy-backend`。最安全的清理方式是短暂停机后删除同名服务并重建唯一一组：

```bash
pm2 delete newsyy-frontend newsyy-backend article-source-hub
cd /www/NewsYY && pm2 start "npm run start" --name newsyy-frontend && pm2 start "npm run start:backend" --name newsyy-backend && cd /www/NewsYY/article-source-hub && pm2 start "npm run start" --name article-source-hub
pm2 save
```

## cron 当前配置

当前用户 crontab 已写入：

```cron
# NewsYY scheduled jobs
0 5 * * * cd /www/NewsYY && /usr/bin/npm run collect:sources >> /www/NewsYY/logs/article-collect.log 2>&1
*/5 * * * * cd /www/NewsYY && /usr/bin/npm run send:scheduled >> /www/NewsYY/logs/scheduled-brief.log 2>&1
```

cron 服务状态已确认：

```text
Active: active (running)
```

后续建议把 5 分钟发送扫描改成带 `flock` 的版本，避免单次发送超过 5 分钟后并发重入：

```cron
*/5 * * * * flock -n /tmp/newsyy-send-scheduled.lock bash -lc 'cd /www/NewsYY && /usr/bin/npm run send:scheduled >> /www/NewsYY/logs/scheduled-brief.log 2>&1'
```

## 常用云端排查命令

```bash
pm2 status
pm2 logs --lines 80
curl http://127.0.0.1:3001/api/health
curl http://127.0.0.1:3200/health
tail -n 100 /www/NewsYY/logs/scheduled-brief.log
tail -n 100 /www/NewsYY/logs/article-collect.log
crontab -l
sudo systemctl status cron --no-pager
```

## 后续注意

- 生产 `.env` 中不要在变量名和 `=` 之间加空格。
- `ARTICLE_SOURCE_HUB_API_KEY` 与 `ARTICLE_HUB_API_KEY` 必须完全一致。
- 改动 `NEXT_PUBLIC_API_BASE_URL` 后需要重新 `npm run build` 并重启前端。
- `/api-backend` 只用于公网 Nginx 路由，后端服务本身仍监听 `/api/...`。
- 首次部署或重建 Article Hub 数据库后，需要重新同步来源配置。
