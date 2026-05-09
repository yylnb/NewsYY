# CHAT-3: 第 3 版定时发送开发与去重验证

## 时间

2026-05-09

## 本轮目标

开启第 3 版开发，把“手动点击发送”升级为“可由 cron 触发的每日自动发送”，并补上去重与有限重试。

## 本轮完成内容

- 阅读并重新确认了 `OVERVIEW.md`、`PLAN.md`、`EXPERIENCE.md`，其中重点吸收了：
  - Windows PowerShell 读取中文文档要显式用 UTF-8。
  - PowerShell 中脚本与提交命令的执行习惯需要更保守。
  - 自动化链路必须优先考虑幂等和可追踪，而不是只复用页面按钮。
- 新增北京时间工具：`lib/brief/date.ts`
- 扩展发送主流程：`lib/brief/send-daily-brief.ts`
  - 允许传入稳定的 `idempotencyKey`
  - 允许外层控制 `runId`
  - `createRunId()` 改为使用北京时间日期
- 扩展发送记录查询：`lib/brief/send-records.ts`
  - 新增“按北京时间日期 + 收件人查找成功发送记录”
- 新增第三版定时脚本：`scripts/send-scheduled-brief.ts`
  - 固定收件人优先读取 `SCHEDULED_RECIPIENT_EMAIL`
  - 未配置时回退到 `TEST_RECIPIENT_EMAIL`
  - 发送前检查同一天是否已成功发送
  - 对搜索、生成、发送失败做有限重试
  - 为同一天同一邮箱生成稳定的 Resend 幂等键
- 新增 `npm run send:scheduled` 脚本
- 新增环境变量示例：
  - `SCHEDULED_RECIPIENT_EMAIL`
  - `SCHEDULED_SEND_MAX_ATTEMPTS`
  - `SCHEDULED_SEND_RETRY_DELAY_MS`
- 新增 cron 示例：`scripts/crontab.example`
- 更新 `PLAN.md`，补充第三版当前实现入口和策略

## 本轮验证

已完成：

- `npm.cmd run typecheck`
- `node --experimental-transform-types -e "import('./scripts/send-scheduled-brief.ts').then(() => console.log('scheduled script import ok'))"`

用户随后执行：

```powershell
npm run send:scheduled
```

返回结果为：

- `ok: true`
- `status: "skipped"`
- `reason: "already_sent"`
- `date: "2026-05-09"`
- `existingRunId: "brief_2026-05-09_w81yrd"`

这表示第三版定时脚本工作正常，并且“同一天不重复发送”的保护已经生效。

## 本轮判断

这次不是“真的再次发送成功”，而是“成功识别到今天已经发过，因此跳过发送”。

从第三版目标看，这是正确结果，因为该版本明确要求：

- 避免重复发送同一天同一封邮件
- cron 触发时具备稳定去重能力

## 相关文件

- `lib/brief/date.ts`
- `lib/brief/send-daily-brief.ts`
- `lib/brief/send-records.ts`
- `scripts/send-scheduled-brief.ts`
- `scripts/crontab.example`
- `.env.example`
- `package.json`
- `PLAN.md`
