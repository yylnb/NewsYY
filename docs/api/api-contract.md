# 前后端接口约定

## 命名原则

第一版的接口围绕“点击发送一封固定晨报”设计。接口名称要直接反映业务动作，不提前暴露用户系统、偏好设置或定时任务概念。

规则：

- 前端页面调用的接口统一放在 `/api` 下。
- 对外 API 使用 kebab-case，例如 `/api/send-brief`。
- 后端内部函数使用 camelCase，例如 `sendDailyBrief`。
- 返回给前端的状态使用固定枚举，方便 UI 进度栏展示。
- 所有 API key 只在服务端使用，不能出现在浏览器请求中。

## 第一版前端页面

### 首页

路径：

```text
/
```

页面组件建议命名：

- `BriefingConsole`
- `RecipientForm`
- `SendProgressRail`
- `BriefPreview`
- `SendResultPanel`

页面职责：

- 展示收件邮箱输入框。
- 点击按钮触发发送。
- 展示四阶段进度。
- 展示晨报预览。
- 展示成功或失败结果。

## 第一版前端调用接口

### 发送今日晨报

接口名称：

```text
POST /api/send-brief
```

前端函数建议命名：

```ts
sendBrief()
```

用途：

登录用户点击按钮后调用。后端会使用当前会话对应的用户邮箱完成检索、生成、渲染和发送整条链路。

请求头：

```http
Authorization: Bearer <user-session-token>
```

请求体：

```json
{}
```

成功响应：

```json
{
  "ok": true,
  "runId": "brief_2026-05-08_001",
  "emailId": "email_abc123",
  "status": "sent",
  "brief": {
    "date": "2026-05-08",
    "title": "科技、全球与足球每日晨报",
    "openingSummary": "今天的重点摘要。",
    "sections": [
      {
        "key": "tech",
        "title": "科技",
        "items": [
          {
            "title": "新闻标题",
            "summary": "新闻摘要。",
            "whyItMatters": "为什么重要。",
            "sourceName": "来源名称",
            "sourceUrl": "https://example.com"
          }
        ]
      }
    ],
    "finalTakeaway": "今日重点总结。"
  }
}
```

失败响应：

```json
{
  "ok": false,
  "runId": "brief_2026-05-08_001",
  "status": "failed",
  "failedStep": "generate",
  "errorCode": "DEEPSEEK_INVALID_JSON",
  "message": "DeepSeek 返回内容不是合法 JSON"
}
```

### 当前用户发送记录

接口名称：

```text
GET /api/send-records
GET /api/send-records/:runId
GET /api/send-quota
```

用途：

登录用户查看自己的发送记录。普通历史接口必须携带普通用户会话 token，只返回当前 `userId` 绑定的记录；未绑定旧记录和其他用户记录不会返回。运营查看全量记录必须走 `/api/admin/send-records*` 并使用 `ADMIN_API_TOKEN`。

请求头：

```http
Authorization: Bearer <user-session-token>
```

状态枚举：

```ts
type SendBriefStatus =
  | "idle"
  | "searching"
  | "generating"
  | "rendering"
  | "sending"
  | "sent"
  | "failed";
```

失败步骤枚举：

```ts
type BriefFailedStep =
  | "validate"
  | "search"
  | "generate"
  | "render"
  | "send";
```

## 可选调试接口

这些接口不是第一封邮件的必需项，但开发阶段很有用。如果实现时间紧，可以先不做。

### 仅生成预览

接口名称：

```text
POST /api/generate-brief-preview
```

前端函数建议命名：

```ts
generateBriefPreview()
```

用途：

只调用智谱搜索和 DeepSeek，不发送邮件。用于调试内容质量。

请求体：

```json
{
  "date": "2026-05-08"
}
```

响应：

```json
{
  "ok": true,
  "runId": "brief_2026-05-08_preview",
  "status": "generated",
  "brief": {}
}
```

### 检查服务状态

接口名称：

```text
GET /api/health
```

前端函数建议命名：

```ts
getHealthStatus()
```

用途：

检查服务端是否运行，以及必要环境变量是否存在。返回时不要泄露 API key 内容。

响应：

```json
{
  "ok": true,
  "service": "daily-brief",
  "checks": {
    "resend": "configured",
    "zhipu": "configured",
    "deepseek": "configured"
  }
}
```

## 后端内部模块命名

建议目录：

```text
lib/brief/
lib/email/
lib/vendors/
```

建议模块和函数：

- `lib/brief/send-daily-brief.ts`：主流程入口。
- `sendDailyBrief()`：执行完整链路。
- `validateSendBriefInput()`：校验收件邮箱。
- `selectDailyBriefSources()`：按用户细主题选择 Article Source Hub 素材，必要时回退智谱搜索。
- `fetchArticleCandidatesFromHub()`：调用 Article Source Hub 并整理候选文章。
- `generateDailyBrief()`：调用 DeepSeek 生成结构化晨报。
- `validateDailyBrief()`：校验晨报 JSON 结构。
- `renderBriefEmailHtml()`：生成邮件 HTML。
- `sendBriefEmail()`：调用 Resend 发送邮件。
- `createRunId()`：生成本次执行 ID。

## 供应商适配层接口

### 智谱搜索适配

模块：

```text
lib/vendors/zhipu-search.ts
```

函数：

```ts
searchWithZhipu(query: string): Promise<SearchResult[]>
```

返回结构：

```ts
type SearchResult = {
  title: string;
  snippet: string;
  url: string;
  sourceName?: string;
  publishedAt?: string;
};
```

### DeepSeek 适配

模块：

```text
lib/vendors/deepseek.ts
```

函数：

```ts
generateWithDeepSeek(messages: DeepSeekMessage[]): Promise<string>
```

说明：

DeepSeek 适配层只负责调用模型并返回原始文本。JSON 解析和业务校验放在 `generateDailyBrief()` 或 `validateDailyBrief()` 中完成。

### Resend 适配

模块：

```text
lib/vendors/resend.ts
```

函数：

```ts
sendWithResend(input: SendEmailInput): Promise<SendEmailResult>
```

返回结构：

```ts
type SendEmailResult = {
  emailId: string;
};
```

## 统一数据结构

### 晨报结构

```ts
type DailyBrief = {
  date: string;
  title: string;
  openingSummary: string;
  sections: DailyBriefSection[];
  finalTakeaway: string;
};
```

### 栏目结构

```ts
type DailyBriefSection = {
  key: string;
  title: string;
  items: DailyBriefItem[];
};
```

### 新闻条目结构

```ts
type DailyBriefItem = {
  title: string;
  summary: string;
  whyItMatters: string;
  sourceName?: string;
  sourceUrl: string;
};
```

## 前端状态和后端步骤映射

| 后端阶段 | 前端状态 | UI 文案 |
| --- | --- | --- |
| `validate` | `idle` 或 `failed` | 校验邮箱 |
| `search` | `searching` | 正在检索 |
| `generate` | `generating` | 正在生成 |
| `render` | `rendering` | 正在排版 |
| `send` | `sending` | 正在发送 |
| 完成 | `sent` | 发送成功 |
| 失败 | `failed` | 发送失败 |

## 当前管理员接口

管理员接口使用 `ADMIN_API_TOKEN` 作为 Bearer token，不复用普通用户登录态。

```text
GET /api/admin/overview
GET /api/admin/source-config
POST /api/admin/source-config
GET /api/admin/rated-articles?sourceId=...&sortBy=assessedAt&limit=50
GET /api/admin/send-records
GET /api/admin/send-records/:runId
GET /api/admin/feedback?limit=50&type=liked_source
POST /api/admin/resend
```

`GET /api/send-quota` 返回当前登录用户当天北京时间内的成功发送额度：

```ts
type DailySendQuota = {
  date: string;
  sentCount: number;
  limit: number;
  remaining: number;
  hasSentToday: boolean;
};
```

当前 `limit` 为 `2`。首页会展示当天是否已成功发送、成功发送数量和剩余额度；`POST /api/send-brief` 会在额度用完时返回 `DAILY_SEND_LIMIT_REACHED`。

`/api/admin/rated-articles` 通过主后端代理 Article Source Hub，返回来源列表和已评分文章列表。已评分文章只读展示 `qualityScore`、`scoreImportance`、`scoreTimeliness`、`scoreAccessibility`、`scoreCredibility`，支持按来源筛选，并支持 `sortBy=assessedAt` 或 `sortBy=publishedAt`。文章 `title` 优先使用 Article Source Hub 的 `aiTitle`，`originalTitle` 保留原始公众号/RSS 标题用于溯源。

`/api/admin/feedback` 只读返回账号页提交的用户反馈，支持 `limit` 和 `type` 筛选。`type` 可选 `liked_source`、`disliked_source`、`bug`、`other`。

```ts
type AdminFeedbackItem = {
  id: string;
  userId: string | null;
  userEmail: string | null;
  feedbackType: "liked_source" | "disliked_source" | "bug" | "other";
  sourceKind: "wechat" | "website" | "other" | null;
  sourceName: string | null;
  sourceUrl: string | null;
  message: string;
  createdAt: string;
};
```

## 当前账号接口

普通账号接口必须携带用户会话 token。账号管理页面使用这些接口修改昵称、绑定邮箱、登录密码和提交结构化反馈。

```text
GET /api/me
POST /api/account/profile
POST /api/account/email/request-code
POST /api/account/email/confirm
POST /api/account/feedback
POST /api/auth/set-password
POST /api/subscription
```

`PublicUser` 当前包含：

```ts
type PublicUser = {
  id: string;
  email: string;
  displayName: string | null;
  subscriptionStatus: "active" | "paused";
  subscriptionActivatedAt: string | null;
  unsubscribeToken: string;
  preferences: UserBriefPreferences;
  hasPassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};
```

邮箱变更必须先向新邮箱发送验证码，再用同一登录会话确认。确认后当前会话继续有效，历史发送记录仍按 `userId` 归属，不按旧邮箱补偿查询。

订阅连续天数以 `subscriptionActivatedAt` 为起点严格计算。暂停订阅或退订会清空该字段；重新启用会从当前时间重新开始计算。

账号反馈提交体：

```ts
type AccountFeedbackInput = {
  feedbackType: "liked_source" | "disliked_source" | "bug" | "other";
  sourceKind?: "wechat" | "website" | "other" | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  message: string;
};
```

保存规则：`message` 必填且最多 1200 字，`sourceName` 最多 120 字，`sourceUrl` 可选但必须是 `http` 或 `https` URL。反馈只入库供后台只读查看，不会自动修改来源池配置。

## 当前偏好接口

偏好接口已经从第一版固定主题演进为登录用户配置接口。

```text
GET /api/preferences
POST /api/preferences
POST /api/preferences/suggestions
```

核心偏好结构：

```ts
type UserBriefPreferences = {
  topicPreset: string;
  includeKeywords: string;
  selectedKeywordsByTopic: Record<string, string[]>;
  customKeywordsByTopic: Record<string, string[]>;
  excludeKeywords: string;
  contentStyle: "brief" | "standard" | "deep";
  scheduledSendTime: string;
  promptAssistEnabled: boolean;
  preferenceSummary: string;
  preferredSources: string;
};
```

保存规则：

- `topicPreset` 使用 `topics:<themeKey,themeKey>` 保存细主题组合。
- `selectedKeywordsByTopic` 保存网站预设关键词芯片。
- `customKeywordsByTopic` 保存用户手写关键词行。
- 后端会过滤非法主题 key，并把关键词 canonical 化。
- `includeKeywords` 由后端从两个 JSON map 扁平去重重算，只作为兼容字段。
- 老用户如果还没有 JSON map，晨报筛选会临时回退旧 `includeKeywords`。

## 错误码

第一版建议固定这些错误码：

- `INVALID_RECIPIENT_EMAIL`
- `MISSING_RESEND_API_KEY`
- `MISSING_ZHIPU_API_KEY`
- `MISSING_DEEPSEEK_API_KEY`
- `ZHIPU_SEARCH_FAILED`
- `DEEPSEEK_REQUEST_FAILED`
- `DEEPSEEK_INVALID_JSON`
- `BRIEF_SCHEMA_INVALID`
- `EMAIL_RENDER_FAILED`
- `RESEND_SEND_FAILED`
- `UNKNOWN_ERROR`
- `DAILY_SEND_LIMIT_REACHED`

## 第一版最小接口清单

必须实现：

- `POST /api/send-brief`

建议实现：

- `GET /api/health`

可延后：

- `POST /api/generate-brief-preview`
