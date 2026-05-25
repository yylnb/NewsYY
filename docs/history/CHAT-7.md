# CHAT-7: 文章来源池、主题体系和按主题关键词偏好

## 时间

2026-05-24 至 2026-05-25

## 本轮目标

把晨报素材链路从“实时搜索优先”调整为“文章来源池优先、智谱搜索兜底”，并把用户偏好从扁平关键词升级为方案一的细主题体系。重点解决三个问题：

- 公众号/RSS 采集、正文下载、评分、打标签和 fakeid 持久化是否真实可用。
- AI/足球等细主题如何统一到前端、后端、Article Source Hub 和 DeepSeek prompt。
- `/preferences` 中预设关键词和自定义关键词混在一起、不同主题关键词串页的问题。

## 本轮完成内容

- 先提交了采集、评分、fakeid 和主题体系基础改动：
  - `f455900 chore: stabilize article hub collection and scoring`
  - `a876f19 feat: unify topic taxonomy and preference matching`
- 确认并修正 Article Source Hub 的采集链路：
  - fakeid 会保存到数据库，避免每次重复查询。
  - 微信公众号采集按 `account -> article -> download` 链路获取文章列表、URL 和正文。
  - 采集结果中的 `fetchedCount`、`insertedCount`、`updatedCount`、`skippedCount`、`failedCount` 含义已澄清。
- 将主题体系统一到方案一：
  - 大类只用于 UI 分组。
  - 文章分类、Article Source Hub 查询和晨报栏目都使用细主题 key。
  - 运行时配置统一到 `config/topic-taxonomy.json`。
  - 主项目和 `article-source-hub` 共用同一份主题配置。
- 调整 DeepSeek 评分与标签策略：
  - 评分维度覆盖重要性、时效性、可读性。
  - 标签数量调整为 5 到 20 个。
  - prompt 要求优先使用已有标准关键词，再补充自由关键词。
  - 关键词 alias 用于解决 `openai` / `OpenAI`、`巴塞罗那` / `巴萨` 这类命中差异。
- 清理 Article Source Hub 的文章素材数据后，允许重新采集、重新评分、重新打标签。
- 修改主项目偏好模型：
  - `selectedKeywordsJson` 保存用户点击的网站预设关键词。
  - `customKeywordsJson` 保存用户手写关键词。
  - `includeKeywords` 保留为派生扁平兼容字段。
- 修改 `/preferences`：
  - 点击预设关键词只切换芯片选中态，不再加入“自定义关键词”输入行。
  - 自定义关键词按当前细主题保存，足球页的自定义关键词不会显示到 AI 页。
  - “已选关键词”按主题分组展示。
- 修改晨报筛选：
  - 生成 `football` 栏目时只使用足球主题关键词做偏好加分。
  - 生成 `ai` 栏目时只使用 AI 主题关键词做偏好加分。
  - 老用户没有新 JSON 字段时，临时回退旧 `includeKeywords`。
- 提交按主题关键词偏好改动：
  - `89cf200 feat: split keyword preferences by topic`

## 本轮关键判断

- 智谱搜索是素材不足时的兜底，不应该在 Article Source Hub 已有最近 24 小时素材时过早触发。
- 足球不应该被简单混进“体育”大类；喜欢足球的用户不一定关注篮球、网球等项目。
- `general_sports` 只用于无法归入具体项目的综合体育新闻。含有篮球人物但主题实际是高尔夫的文章，可以归入综合体育或更合适的具体项目，不能用关键词命中强行覆盖 DeepSeek 的主题判断。
- 预设关键词和自定义关键词都是用户偏好，但二者在 UI 和存储上必须分开。

## 本轮验证

已完成：

- `npm.cmd run db:generate`
- `npm.cmd run typecheck`
- `git diff --check`

说明：

- 当前根目录 `.env` 没有可读取的 `DATABASE_URL`，因此没有执行 `npm.cmd run db:migrate`。
- 新迁移文件已创建：`prisma/migrations/20260525000100_add_topic_keyword_preferences/migration.sql`。
- 需要在确认目标数据库是安全开发库后，再执行迁移验证端到端偏好保存。

## 当前状态

截至本轮结束：

- 方案一主题体系已经落地到主项目和 Article Source Hub。
- `/preferences` 已按主题拆分预设关键词和自定义关键词。
- 晨报筛选已按主题隔离关键词偏好。
- 代码提交已完成，文档正在同步更新。

## 下一步

1. 确认 `.env` 中 `DATABASE_URL` 指向本地或安全开发库。
2. 执行 `npm.cmd run db:migrate` 应用主项目新迁移。
3. 启动前后端，在 `/preferences` 做真实保存、刷新恢复和主题切换验证。
4. 重新运行采集和评分后，再执行 `npm.cmd run send:with-collect` 验证晨报不因无素材过早调用智谱。
