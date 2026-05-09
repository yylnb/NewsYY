# CHAT-4: 第 4 版用户系统启动

## 时间

2026-05-09

## 本轮目标

开启第 4 版开发，把单人测试工具升级为具备基础用户身份和订阅状态的多用户产品。

## 本轮完成内容

- 阅读并确认 `OVERVIEW.md`、`PLAN.md`、`EXPERIENCE.md`，重点沿用：
  - 中文文档读取必须显式使用 UTF-8。
  - 后端继续保持独立端口。
  - 自动化发送要优先保证幂等、可追踪和避免重复发送。
- 扩展 Prisma 数据模型：
  - `User`
  - `EmailLoginCode`
  - `UserSession`
  - `SendRecord.userId`
- 新增迁移：`prisma/migrations/20260509000100_add_users_and_sessions/migration.sql`
- 新增邮箱验证码登录服务：`lib/auth/service.ts`
  - 请求验证码
  - 验证验证码
  - 创建用户会话
  - 读取当前用户
  - 启用 / 暂停订阅
  - 退订 token
- 新增 auth 类型：`lib/auth/types.ts`
- 扩展后端路由：
  - `POST /api/auth/request-code`
  - `POST /api/auth/verify-code`
  - `GET /api/me`
  - `POST /api/subscription`
  - `GET /api/unsubscribe`
- 扩展 `POST /api/send-brief`：
  - 带 Bearer token 时使用当前用户邮箱发送
  - 发送记录绑定 `userId`
  - 用户暂停订阅时拒绝发送
  - 未登录时保留原测试邮箱发送能力
- 扩展定时脚本：
  - 有 active 用户时按用户列表逐个发送
  - 跳过 paused 用户
  - 没有用户时回退到第三版固定收件人
- 邮件模板支持退订链接。
- 首页新增用户登录和订阅状态面板。
- 历史记录详情显示 `用户 ID`。
- 更新 `.env.example`：
  - `AUTH_SECRET`
  - `BACKEND_PUBLIC_URL`
- 更新 `PLAN.md` 第 4 版当前状态。
- 更新 `EXPERIENCE.md`，记录 Prisma Client 生成经验。

## 本轮验证

已完成：

- `npm.cmd run db:generate`
- `npm.cmd run db:migrate`
- `npm.cmd run typecheck`
- `node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"`
- `node --experimental-transform-types -e "import('./scripts/send-scheduled-brief.ts').then(() => console.log('scheduled script import ok'))"`
- mock 登录服务数据库验证：
  - 请求验证码返回 `debugCode`
  - 验证码登录创建用户和会话
  - 订阅状态可从 `active` 切到 `paused` 再切回 `active`
  - 验证用测试账号 `codex-v4-test@example.com` 已恢复为 `paused`，避免定时任务误发

## 后续注意

- mock 模式下请求验证码会直接返回 `debugCode`，方便本地验证登录流程。
- 真实邮件验证码依赖 `RESEND_API_KEY` 与 `EMAIL_FROM`。
