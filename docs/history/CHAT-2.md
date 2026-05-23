# CHAT-2: 第 2 版开发与历史记录排障

## 时间

2026-05-09

## 本轮目标

推进第 2 版开发，引入数据库持久化发送记录，并提供历史发送页面，方便查看最近发送结果和定位失败阶段。

## 第 2 版完成内容

- 引入 Prisma 和 PostgreSQL。
- 新增发送记录模型：`SendRecord`。
- 在发送主流程中记录：
  - 收件邮箱
  - 请求时间
  - 生成状态
  - 发送状态
  - 失败阶段
  - 错误码与错误信息
  - 邮件 ID
  - 晨报 JSON
- 新增独立数据库访问层：`lib/db/prisma.ts`
- 新增发送记录仓储：`lib/brief/send-records.ts`
- 后端新增历史接口：
  - `GET /api/send-records`
  - `GET /api/send-records/:runId`
- 前端新增历史页面：`/history`
- 首页新增“查看发送记录”入口

## 本轮验证

完成过以下验证：

- `npm.cmd run db:generate`
- `npm.cmd run typecheck`
- `npm.cmd run build`

用户随后在本机执行：

```powershell
npm run db:migrate
```

迁移成功，数据库 `newsyy_v2` 和 `SendRecord` 表已建立。

## 排障过程

用户反馈：

- QQ 邮箱确实成功收到邮件。
- 但点击“查看发送记录”后历史页显示 `0` 条。

排查后确认：

1. PostgreSQL 可连接，迁移已成功。
2. 直接读取数据库时，最初 `SendRecord` 为空。
3. 进一步单独调用记录函数与发送函数后，确认代码本身可以正常写库。
4. 但 `http://localhost:3001/api/send-records` 仍返回空数组。

最终定位为：

- `3001` 端口上运行的是旧的后端进程。
- 该进程没有加载当前 `.env` 中的 `DATABASE_URL`。
- 所以邮件发送仍可成功，但历史记录逻辑被跳过，页面只能看到空列表。

## 本轮修正

- 重启后端进程，让 `3001` 重新加载最新 `.env`。
- 改造历史接口逻辑：
  - 如果后端没有加载 `DATABASE_URL`，不再返回空数组伪装成“0 条记录”。
  - 改为返回明确错误：后端未加载数据库配置，需要重启。
- 清理调试时写入的测试记录，避免污染历史页。

## 当前状态

截至本轮结束：

- 第 2 版发送记录与历史页功能已完成。
- 历史接口可正确读取 PostgreSQL。
- 用户确认重新测试后功能正常。

## 相关文件

- `prisma/schema.prisma`
- `prisma.config.ts`
- `lib/db/prisma.ts`
- `lib/brief/send-records.ts`
- `lib/brief/send-daily-brief.ts`
- `backend/server.ts`
- `components/HistoryConsole.tsx`
- `app/history/page.tsx`
- `components/BriefingConsole.tsx`
