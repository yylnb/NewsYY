# CHAT-1: 第 0 版到第 1 版开发记录

## 时间

2026-05-08 至 2026-05-09

## 本轮目标

根据已有 Markdown 文档启动项目开发，先完成第 0 版可运行基础，再推进第 1 版「点击按钮发送 AI 晨报」链路。

产品目标保持为一个单用途晨报发送控制台：用户输入收件邮箱，点击发送，后端完成新闻检索、AI 生成、邮件渲染和邮件发送，页面展示结果与晨报预览。

## 已阅读的项目文档

- `website-overview.md`
- `development-plan.md`
- `frontend-style-guide.md`
- `api-contract.md`

这些文档明确了当前阶段不做用户系统、偏好设置、定时发送、数据库、历史记录和后台管理，优先跑通完整邮件链路。

## 第 0 版完成内容

第 0 版建立了可运行的网站基础。

- 初始化 Next.js + TypeScript + Tailwind 项目骨架。
- 复用 `styles/design-tokens.css`，搭建晨报控制台首页。
- 创建 `.env.example`，列出必要环境变量。
- 前端默认运行在 `3000`。
- 后端拆分为独立 Node 服务，默认运行在 `3001`。
- 前端通过 `NEXT_PUBLIC_API_BASE_URL` 调用独立后端。
- 后端提供 `/api/health` 和 `/api/send-brief`。
- 保留 `USE_MOCK_SERVICES=true`，用于不调用真实供应商时快速验证页面与接口。

相关提交：

- `dd90724 Initialize v0 split frontend backend scaffold`

## 第 1 版完成内容

第 1 版接入了真实 AI 晨报链路。

- 新增智谱搜索适配层：`lib/vendors/zhipu-search.ts`
- 新增 DeepSeek 适配层：`lib/vendors/deepseek.ts`
- 新增 Resend 邮件适配层：`lib/vendors/resend.ts`
- 新增 HTML 邮件模板：`lib/email/render-brief-email-html.ts`
- 改造主流程：`lib/brief/send-daily-brief.ts`
- 后端流程变为：智谱搜索 -> DeepSeek 生成结构化 JSON -> 渲染 HTML -> Resend 发送。
- 前端发送成功后展示邮件 ID 和生成的晨报预览。

相关提交：

- `2d68a39 Connect v1 AI brief pipeline`

## 关键调试与修复

首次真实调用后，智谱 API 确实被调用，但页面返回「栏目搜索结果不足 3 条」。这说明失败点不是没有等待 API，而是后端对搜索结果数量的判断过硬。

随后做了两次修正：

- `1fde51c Relax Zhipu search fallback handling`
- `5625bee Allow sparse search results to proceed`

修正后的行为：

- 每个栏目先按最近 24 小时搜索。
- 搜索结果不足时自动放宽搜索词。
- 再不足时取消时间过滤继续搜索。
- 搜索结果会合并去重。
- 只有某个栏目完全没有结果时才判定搜索失败。
- 如果某个栏目只有 1 到 2 条，也继续交给 DeepSeek 生成，不再中断整条链路。

最终用户确认真实发送成功。

## 当前运行方式

开发阶段使用两个终端运行：

```bash
npm run dev
npm run dev:backend
```

默认端口：

- 前端：`http://localhost:3000`
- 后端：`http://localhost:3001`

## 当前必要环境变量

```env
USE_MOCK_SERVICES=false
RESEND_API_KEY=
ZHIPU_API_KEY=
DEEPSEEK_API_KEY=
EMAIL_FROM=
TEST_RECIPIENT_EMAIL=
BACKEND_PORT=3001
FRONTEND_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001
DEEPSEEK_MODEL=deepseek-v4-flash
ZHIPU_SEARCH_ENGINE=search_std
```

## 当前状态

截至本轮结束：

- 第 0 版完成并提交。
- 第 1 版真实 AI 晨报链路完成并提交。
- 用户本机确认真实邮件发送成功。
- 工作区在写入总结文档前为干净状态。

下一阶段可以继续推进：

- 增加后端日志，记录每次搜索、生成、发送的耗时和失败阶段。
- 增加发送记录持久化。
- 优化搜索 query 和内容质量。
- 增加预览接口，先生成不发送。
- 为生产部署补充 PM2/Nginx 配置。
