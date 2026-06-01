# CHAT-12: 账号管理、连续订阅天数与发送额度

## 时间

2026-05-28

## 本轮目标

把首页“欢迎回来”里的密码更新拆到独立账号管理页，并让普通用户导航同步增加“账号管理”。同时补充暂停订阅前的挽回确认，避免用户误清空连续订阅天数。

## 本轮完成内容

- 新增 `/account` 账号管理页：
  - 修改昵称。
  - 更改绑定邮箱，必须向新邮箱发送验证码并确认。
  - 设置或更新登录密码。
- 首页登录后“欢迎回来”板块只保留账号与订阅摘要，不再出现密码输入和“更新密码”按钮。
- 新增普通用户共享导航组件，普通页面导航统一为「首页 / 偏好设置 / 发送记录 / 账号管理」。
- 新增 `User.displayName` 和 `User.subscriptionActivatedAt`：
  - 新用户启用订阅时记录连续订阅开始时间。
  - 暂停订阅或退订会清空连续订阅开始时间。
  - 重新启用订阅会从当前时间重新计算。
- 点击“暂停订阅”前展示站内确认弹窗，提示暂停后不会再收到定时晨报，连续订阅天数会清零。
- 新增账号接口：
  - `POST /api/account/profile`
  - `POST /api/account/email/request-code`
  - `POST /api/account/email/confirm`
- 新增手动发送额度：
  - `GET /api/send-quota`
  - 当前每个用户每天最多成功手动发送 2 封。
  - 首页展示当天是否已发送、成功发送数和剩余额度。
  - 后端在额度用完时返回 `DAILY_SEND_LIMIT_REACHED`。

## 本轮排障

- 初次启动后端时报错，根因是代码已读取 `displayName` / `subscriptionActivatedAt`，但本地数据库尚未应用新迁移。
- 执行 `npm.cmd run db:migrate` 后，`20260527000200_add_account_management_fields` 已应用到本地 `newsyy_v2`，后端健康检查恢复正常。

## 本轮验证

- `npm.cmd run db:generate`
- `npm.cmd run db:migrate`
- `npm.cmd run typecheck`
- `node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"`
- `GET http://localhost:3001/api/health`
- `GET /`、`/preferences`、`/history`、`/account` 均返回 200。

## 后续注意

- 拉取本次代码后，需要在确认 `DATABASE_URL` 指向安全目标库后运行 `npm.cmd run db:migrate`，否则 `/api/me`、定时脚本或账号页会因为缺少新列报错。
- `config/source-config.json` 在本轮开始前已有未提交来源配置变更，本轮没有把它纳入账号管理提交。
