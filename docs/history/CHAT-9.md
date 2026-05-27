# CHAT-9: 管理后台评分巡检、四维评分和 AI 编辑标题

## 时间

2026-05-27

## 本轮目标

增强 `/admin` 的运营巡检能力：先增加已评分文章的只读评分查看，再优化后台导航和发送记录工作流；随后排查“可信度一直为 0”，并把素材层评分与标题能力升级为更适合晨报生成的形态。

## 本轮完成内容

- 增加已评分文章查看：
  - Article Source Hub 新增 `GET /api/articles/rated`。
  - 主后端新增 `GET /api/admin/rated-articles`，复用 `ADMIN_API_TOKEN` 并代理 Hub，避免前端暴露 Hub API key。
  - `/admin` 新增“已评分文章”区域，只读展示总分、重要性、时效性、可读性和可信度。
  - 支持按来源筛选，支持按评分时间或发布时间排序，不提供修改评分入口。
- 优化 `/admin` 信息架构：
  - 增加固定锚点导航，快速定位后台入口、来源池、概览、健康、已评分文章和发送记录。
  - 发送记录改为统一工作区：选中某次发送后，同一区域展示对应失败日志、记录详情和手动重发入口。
  - 修复晨报条目预览使用 AI 标题作为 React key 的问题，改为使用 `sectionKey + sourceUrl + index`，避免不同文章同标题时报 key 冲突。
- 修复四维评分：
  - 排查确认旧 prompt 只要求三维评分，导致 `scoreCredibility` 被静默写入 `0`。
  - DeepSeek 评分改为重要性 30%、时效性 30%、可读性 15%、可信度 25%。
  - 缺失 `credibilityScore` 时不再静默写 0。
- 实现 AI 编辑标题：
  - Article Source Hub `Article` 新增 `aiTitle`，原始 `title` 继续保留。
  - 评分 prompt 要求 DeepSeek 输出事实型编辑标题。
  - Article Hub API 的 `title` 优先返回 `aiTitle`，同时用 `originalTitle` 保留原始标题。
  - 主应用和 `/admin` 接入 `originalTitle`，后台可同时查看展示标题和来源原标题。
- 提交实现：
  - `ef1c45b feat: show rated articles in admin`
  - `044faeb feat: improve admin navigation and records`
  - `6459cbe fix: use stable brief item keys`
  - `9704bf8 fix article credibility scoring`
  - `cfae4cd feat: store ai article titles`

## 本轮验证

已完成：

- `npm run typecheck`
- `cd article-source-hub && npm run typecheck`
- `git diff --check`
- 只读确认数据库存在 `article_source_hub.Article.aiTitle` 列。
- 用脚本验证旧文章未重评时，Article Hub 接口会用原标题作为 `title` 兜底，并返回 `originalTitle`。

没有执行：

- 没有运行真实 DeepSeek 批量重评，避免触发大量模型调用。
- 没有执行真实晨报发送，避免触发 Resend 投递。

## 文档和经验

- README、API contract、Article Source Hub 参考、开发计划、项目概览和样式记录已补充后台评分巡检、管理员接口、四维评分和 AI 编辑标题说明。
- `EXPERIENCE.md` 增加相关案例：
  - 数据模型有四维字段，不代表 prompt 真的生成了四维评分。
  - AI 编辑标题要单独存储，不能覆盖原始来源标题。
  - React 列表 key 不能使用 AI 生成标题。

## 当前状态

- `/admin` 已支持查看已评分文章评分、来源筛选和排序。
- 发送记录区已经按“某次发送 - 对应失败日志 - 详情与重发”组织。
- 新文章评分链路支持四维评分和 AI 编辑标题。
- 旧文章需要重新运行 Article Hub 评分任务，才能补齐非零可信度和真实 AI 编辑标题；未重评旧文章会用原标题兜底，不会中断晨报。
- 工作区仍有一个非本轮文档改动：`config/source-config.json`，本轮提交不应纳入。

## 下一步

1. 在可接受模型调用成本的时间窗口运行 `cd article-source-hub && npm run assess`，逐步重评旧文章。
2. 在 `/admin` 验证旧文章重评后的可信度、总得分、AI 标题和原标题。
3. 执行一次安全测试晨报，确认条目标题来自 `aiTitle`，来源链接仍指向原文。
