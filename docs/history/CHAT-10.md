# CHAT-10: 发送记录隔离、普通导航收敛与发件地址拆分

## 时间

2026-05-27

## 本轮目标

修复普通用户在 `/history` 能看到其他邮箱发送记录的问题，同时收敛普通页面顶部导航，并把验证码邮件和晨报邮件的发件地址拆开配置。

## 本轮完成内容

- 重新阅读 README、EXPERIENCE 和 docs 里的 Markdown，确认现有边界：
  - 普通用户系统依赖邮箱登录会话。
  - 管理后台使用独立 `ADMIN_API_TOKEN`。
  - 发送记录已经有 `SendRecord.userId`。
- 修复普通历史接口：
  - `GET /api/send-records` 先校验普通用户会话，再按当前 `user.id` 查询。
  - `GET /api/send-records/:runId` 先校验普通用户会话，再按 `runId + userId` 查询；跨用户记录返回不存在。
  - 旧的 `userId = null` 记录不在普通历史页展示，只能由后台查看。
- 保持后台接口不变：
  - `/api/admin/send-records*` 继续使用 `ADMIN_API_TOKEN`，仍可查看全量记录。
- 修复前端历史页：
  - `/history` 从 `localStorage["newsyy.authToken"]` 读取普通用户 token。
  - 历史列表和详情请求都带 `Authorization: Bearer <token>`。
  - 未登录时提示先回发送台登录。
- 统一普通页面导航：
  - `/`、`/preferences`、`/history` 顶部导航统一为「发送台 / 偏好设置 / 发送记录」。
  - 普通导航不再暴露「管理后台」。
  - `/admin` 页面保留，但移除顶部导航链接，只保留令牌访问入口。
- 拆分发件地址：
  - 验证码邮件优先使用 `VERIFY_EMAIL_FROM`。
  - 晨报发送和后台重发优先使用 `BRIEF_EMAIL_FROM`。
  - 二者都保留旧 `EMAIL_FROM` 作为兼容回退。
  - `.env.example` 示例改为：
    - `EMAIL_FROM=NewsYY <DailyBrief@newsyy.top>`
    - `BRIEF_EMAIL_FROM=NewsYY <Brief@newsyy.top>`
    - `VERIFY_EMAIL_FROM=NewsYY <Vertify@newsyy.top>`

## 本轮验证

- `npm.cmd run typecheck`
- `node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"`

## 提交记录

- `641f38f fix: isolate user send history`
- `880db81 feat: split email sender addresses`

## 后续注意

- 如果生产环境要立即启用拆分发件地址，需要在 `.env` 中补充 `BRIEF_EMAIL_FROM` 和 `VERIFY_EMAIL_FROM`，并确认 Resend 对应域名和发件地址已经验证。
- 普通历史页只认 `userId` 归属，不按邮箱补偿匹配旧记录，避免重新引入越权风险。
