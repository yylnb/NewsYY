# CHAT-8: 定时采集与按用户时间发送

## 时间

2026-05-27

## 本轮目标

确认“每天 05:00 采集入库文章，用户设定时间发送晨报”的实现方式，并把现有定时发送从“执行一次给所有 active 用户发”改为“按用户设定时间扫描发送”。

## 本轮完成内容

- 重新阅读 README、EXPERIENCE 和 docs 中与 Article Source Hub、定时任务、评分、偏好和部署相关的文档。
- 确认当前实现状态：
  - Article Source Hub 已支持采集、入库去重、DeepSeek 三维评分和打标签。
  - 主应用已支持 24 小时 Hub 素材优先、原始分 70% + 喜好分 30%、按内容风格选 2/4/8 条。
  - 原 `send:scheduled` 是一次性脚本，不会常驻等待用户发送时间。
- 制定并实现“采集与发送分离”的改造：
  - `User` 新增 `scheduledSendTime`，默认 `08:00`，按北京时间解释。
  - 偏好接口和 `/preferences` 页面支持保存晨报发送时间。
  - `send:scheduled` 增加 `skipped/not_due`，未到点用户不调用 DeepSeek 或 Resend。
  - 新增 `collect:sources`，只请求 Article Source Hub `/api/collect/run`，不发送邮件。
  - `send:with-collect` 保留为手动端到端联调入口。
  - 更新 `scripts/crontab.example` 为“05:00 采集 + 每 5 分钟扫描发送”。
- 提交实现：
  - `7f3ef6a feat: schedule briefs by user send time`

## 本轮验证

已完成：

- `npm.cmd run db:generate`
- `npm.cmd run typecheck`
- `git diff --check`
- `send-scheduled-brief.ts` 导入验证
- `collect-sources.ts` 导入验证
- `collect-and-send-brief.ts` 导入验证

没有执行：

- `npm.cmd run db:migrate`，避免在未再次确认目标库时修改数据库结构。
- `npm run send:scheduled`，避免触发真实 DeepSeek、Resend 和邮件发送。
- `npm run collect:sources`，避免触发真实采集和模型评分。

## 用户确认的问题

用户问：在 Linux 云服务器上是否只要启动一次 `npm run send:scheduled`。

结论：不是。`send:scheduled` 是一次性扫描脚本，执行后会退出。生产环境需要用 PM2/systemd 托管前端、主后端和 Article Source Hub，再用 cron 自动调用：

```cron
0 21 * * * cd /path/to/NewsYY-v2 && /usr/bin/npm run collect:sources >> /path/to/NewsYY-v2/logs/article-collect.log 2>&1
*/5 * * * * cd /path/to/NewsYY-v2 && /usr/bin/npm run send:scheduled >> /path/to/NewsYY-v2/logs/scheduled-brief.log 2>&1
```

如果服务器时区是 `Asia/Shanghai`，第一条可改为 `0 5 * * *`。

用户又问：中午 12:52 手动运行 `npm run send:scheduled`，如果用户今天没发过，是否能测试定时发送。

结论：可以。只要用户是 `active`、用户 `scheduledSendTime` 早于或等于当前北京时间、今天没有成功发送记录，并且 `.env`、数据库、Resend、DeepSeek、Article Source Hub 等配置可用，就会发送。若今天已发过会返回 `skipped/already_sent`；若未到用户时间会返回 `skipped/not_due`。

## 当前状态

- 按用户发送时间的定时逻辑已实现并提交。
- 文档已补充 Linux 自动运行说明。
- 工作区仍有一个本轮未处理的既有改动：`config/source-config.json`。

## 下一步

1. 确认目标数据库后运行 `npm.cmd run db:migrate`，应用 `scheduledSendTime` 字段。
2. 用一个测试用户在 `/preferences` 保存发送时间，例如 `07:30`，刷新确认能恢复。
3. 在当天未发送的测试用户上运行 `npm.cmd run send:scheduled` 验证真实发送或跳过状态。
4. 部署到 Linux 后配置 PM2/systemd 和 crontab，确认日志文件持续写入。
