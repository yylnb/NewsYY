# CHAT-5: 第 5 版偏好设置与搜索提示词收敛

## 时间

2026-05-09 至 2026-05-10

## 本轮目标

开启第 5 版开发，在第 4 版用户系统基础上增加用户级晨报偏好，并让偏好在下一次手动发送或定时发送时真实生效；同时解决偏好接入后触发智谱搜索安全拦截的问题。

## 本轮完成内容

- 阅读并确认 `OVERVIEW.md`、`PLAN.md`、`EXPERIENCE.md` 与 `CHAT-1.md` 到 `CHAT-4.md`。
- 按 `EXPERIENCE.md` 记录的方式，使用 UTF-8 重新读取中文文档，避免乱码误判。
- 扩展 Prisma 数据模型，在 `User` 上新增：
  - `topicPreset`
  - `includeKeywords`
  - `excludeKeywords`
  - `contentStyle`
- 新增迁移：`prisma/migrations/20260509000200_add_user_preferences/migration.sql`
- 扩展认证类型与用户公开对象：
  - `TopicPreset`
  - `ContentStyle`
  - `UserBriefPreferences`
  - `PreferencesResponse`
- 扩展认证服务：`lib/auth/service.ts`
  - 读取用户时返回偏好。
  - 保存偏好时做枚举收窄与关键词清洗。
- 扩展后端路由：`backend/server.ts`
  - `GET /api/preferences`
  - `POST /api/preferences`
  - 登录用户手动发送时把用户偏好传入 `sendDailyBrief()`。
- 扩展定时脚本：`scripts/send-scheduled-brief.ts`
  - 按 active 用户发送时把每个用户的偏好传入生成链路。
- 扩展发送主流程：`lib/brief/send-daily-brief.ts`
  - 主题偏好影响搜索 query 基础方向。
  - 排除关键词先过滤搜索结果，再传入写作 prompt。
  - 关注关键词不再直接拼进智谱搜索词，而是用于候选结果排序与 DeepSeek 写作优先级。
  - 内容风格影响 DeepSeek 写作指令，但保持 JSON schema 不变。
- 扩展智谱搜索适配层：`lib/vendors/zhipu-search.ts`
  - 搜索失败时把实际 `query` 附在错误消息里，便于定位被风控拦截的搜索词。
- 扩展首页：`components/BriefingConsole.tsx`
  - 登录后显示偏好设置面板。
  - 支持主题选择、内容风格、关注关键词、排除关键词。
  - 保存后下一次发送生效。
- 补充样式：`app/globals.css`
  - `textarea`、禁用输入框、偏好面板与响应式偏好网格。
- 新增 `AUTH_SECRET` 配置要求：
  - `.env.example` 中保留占位值。
  - 开发或部署时需要在 `.env` 中填入长随机字符串。
- 新增 `PROMPT_DESIGN.md`，单独记录偏好、搜索词和写作 prompt 的设计边界。

## 智谱风控排障

偏好设置完成后，首次真实发送出现：

```text
智谱搜索失败：系统检测到输入或生成内容可能包含不安全或敏感内容
```

排查后做了两轮修正：

1. 第一轮修正
   - 发现“关注关键词”被直接拼进每个智谱搜索 query。
   - 改为：关注关键词只用于本地候选结果排序和 DeepSeek 写作阶段，不再直接发给智谱。

2. 第二轮修正
   - 仍然触发拦截后，继续收紧全球栏目固定搜索词。
   - 把 `国际政治 / 地缘冲突 / 国际局势` 这类更容易触发风控的词，改成 `国际新闻 / 宏观经济 / 政策 / 市场 / 全球要闻` 这类更中性的新闻检索词。
   - 单条 query 被智谱拦截时，不再整次失败，而是记录日志后继续尝试下一条回退 query。

最终用户再次测试后确认发送成功。

## 配置确认

用户在本轮还确认了 `AUTH_SECRET` 的用途与配置方式：

- 该变量需要写入 `.env`，而不是只留在 `.env.example`。
- 值应为足够长的随机字符串，用于登录验证码和会话 token 的哈希盐。
- 修改 `AUTH_SECRET` 后，旧会话会失效，需要重新登录。

## 本轮验证

已完成：

- `npm.cmd run db:generate`
- `npm.cmd run typecheck`
- `node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"`
- `node --experimental-transform-types -e "import('./scripts/send-scheduled-brief.ts').then(() => console.log('scheduled script import ok'))"`
- `npm.cmd run build`

说明：

- `db:generate` 第一次因沙箱网络限制失败，授权后成功。
- `npm.cmd run build` 第一次在沙箱内因 `spawn EPERM` 失败，授权后成功。
- `npm.cmd run db:migrate` 未实际执行成功。安全审核拒绝了该操作，因为无法确认当前 `DATABASE_URL` 是否一定指向安全的本地开发库。需要用户确认数据库目标后手动执行。
- 用户在修复搜索词后进行了真实发送验证，结果成功。

## 当前状态

截至本轮结束：

- 第 5 版代码实现已完成并通过类型检查、模块导入和生产构建验证。
- 用户偏好设置面板、偏好接口、手动发送链路、定时发送链路都已接通。
- 智谱搜索风控问题已通过搜索词收敛与回退机制修正，用户确认真实发送成功。
- 数据库迁移文件已创建，但迁移是否已在用户本地数据库执行，需要以用户本机状态为准。

## 相关文件

- `prisma/schema.prisma`
- `prisma/migrations/20260509000200_add_user_preferences/migration.sql`
- `lib/auth/types.ts`
- `lib/auth/service.ts`
- `lib/brief/send-daily-brief.ts`
- `lib/vendors/zhipu-search.ts`
- `backend/server.ts`
- `scripts/send-scheduled-brief.ts`
- `components/BriefingConsole.tsx`
- `app/globals.css`
- `EXPERIENCE.md`
- `PROMPT_DESIGN.md`
