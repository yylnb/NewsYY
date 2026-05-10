# CHAT-6: 第 6 版后台管理启动

## 时间

2026-05-10

## 本轮目标

开启第 6 版开发，优先补齐产品化与运营所需的最小后台能力：查看概览指标、查看失败日志、查看记录详情、手动重发指定晨报。

## 本轮完成内容

- 阅读并重新确认 `OVERVIEW.md`、`PLAN.md`、`EXPERIENCE.md` 与 `CHAT-1.md` 到 `CHAT-5.md`。
- 按 `EXPERIENCE.md` 记录的方式，使用 UTF-8 重新读取中文文档，避免乱码误判。
- 确认第六版第一步不新增 Prisma 迁移，直接复用现有 `User` 与 `SendRecord`。
- 新增管理员类型：`lib/admin/types.ts`
- 新增后台服务：`lib/admin/service.ts`
  - 管理员 Bearer token 鉴权
  - 运营概览聚合
  - 最近发送记录列表
  - 失败日志列表
  - 单条发送记录详情
  - 基于历史 `briefJson` 的后台手动重发
- 扩展环境变量读取：`lib/config/env.ts`
  - 支持 `ADMIN_API_TOKEN`
  - 健康检查中显示管理员令牌配置状态
- 扩展发送记录查询：`lib/brief/send-records.ts`
  - 支持按状态筛选记录
- 扩展后端路由：`backend/server.ts`
  - `GET /api/admin/overview`
  - `GET /api/admin/send-records`
  - `GET /api/admin/send-records/:runId`
  - `POST /api/admin/resend`
- 新增后台页面：`app/admin/page.tsx`
- 新增后台前端控制台：`components/AdminConsole.tsx`
  - 本地保存管理员令牌
  - 查看运营指标
  - 查看环境健康检查
  - 查看最近发送记录
  - 查看失败日志
  - 查看记录详情与晨报预览
  - 手动重发指定晨报
- 更新主页面与历史页导航，增加后台入口。
- 更新样式：`app/globals.css`
- 更新配置示例：`.env.example`
- 更新文档：`PLAN.md`、`EXPERIENCE.md`

## 第六版当前实现边界

- 后台鉴权不复用普通用户登录态，而是使用 `.env` 中的 `ADMIN_API_TOKEN`。
- 手动重发优先复用历史记录里的 `briefJson`，不重新触发智谱搜索和 DeepSeek 生成。
- 如果历史记录绑定的用户当前已暂停订阅，后台拒绝重发，避免绕过用户退订状态。
- 本轮没有新增 Prisma 迁移，降低上线阻力。

## 本轮验证

已完成：

- `npm.cmd run typecheck`
- `node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"`
- `npm.cmd run build`

说明：

- 直接用 Node 原生 `import()` 校验 `app/admin/page.tsx` 会因为 `.tsx` 扩展名报 `ERR_UNKNOWN_FILE_EXTENSION`，这不是业务错误，因此改用 `next build` 做正式前端验证。
- `npm.cmd run build` 在沙箱内先因 `spawn EPERM` 失败，升级权限后构建成功。

## 当前状态

截至本轮结束：

- 第 6 版后台管理最小闭环已经落地。
- 不需要新增数据库迁移即可查看运营指标、失败日志和执行手动重发。
- 代码已通过类型检查和生产构建验证。

## 下一步

1. 用本机 `.env` 中的 `ADMIN_API_TOKEN` 实测 `/admin` 页面。
2. 选择一条已有 `briefJson` 的记录执行后台重发验证。
3. 后续在第 6.2 中继续补新闻去重、来源可信度排序和内容长度控制。
