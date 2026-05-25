# PROMPT DESIGN

## 目标

这个文件单独记录第 5 版之后，晨报生成链路里与 prompt 和搜索词有关的设计约束，避免以后在优化偏好、搜索或写作时重新踩坑。

## 一、搜索 prompt 的边界

智谱搜索接口在这里应被视为“新闻关键词检索接口”，不是自由提示词接口。

搜索 query 的目标：

- 稳定拿到公开新闻候选结果
- 保持固定栏目覆盖
- 尽量减少被供应商安全风控拦截的概率

搜索 query 不应该承担的职责：

- 不要直接承载用户完整偏好意图
- 不要直接承载内容风格要求
- 不要写成长句式自然语言指令
- 不要把“关注关键词”和基础 query 无约束拼接

## 二、偏好应该放在哪一层

用户偏好有四类：

- `topicPreset`
- `includeKeywords`
- `selectedKeywordsByTopic`
- `customKeywordsByTopic`
- `excludeKeywords`
- `contentStyle`

推荐放置层次如下：

1. `topicPreset`
   - 可以影响“选哪一套基础 query 模板”
   - 当前复用为多主题选择字段，格式为 `topics:<key,key>`
   - 主题决定本次检索和写作需要输出哪些栏目，上限由前端控制为 5 个
   - 主题选项来自 `config/topic-taxonomy.json` 的集中配置，不应该散落在组件里

2. `includeKeywords`
   - 当前是派生兼容字段，由 `selectedKeywordsByTopic` + `customKeywordsByTopic` 扁平去重得到
   - 不作为用户手写关键词的唯一真实来源
   - 不直接拼进智谱 query
   - 用于本地候选结果排序
   - 用于 DeepSeek 写作 prompt 里的优先级说明

3. `selectedKeywordsByTopic`
   - 保存用户点击的网站预设关键词
   - 结构为 `{ [themeKey]: string[] }`
   - 只在对应主题栏目里参与偏好加分
   - 保存时做 canonical 化，避免 `openai` / `Open AI` / `OpenAI` 这类写法差异导致命中失败

4. `customKeywordsByTopic`
   - 保存用户手写的自定义关键词
   - 结构为 `{ [themeKey]: string[] }`
   - 只在对应主题栏目里参与偏好加分
   - 不和网站预设关键词混在同一个输入区展示

5. `excludeKeywords`
   - 不直接拼进智谱 query
   - 用于本地候选结果过滤
   - 用于 DeepSeek 写作 prompt 里的排除提醒

6. `contentStyle`
   - 只影响 DeepSeek 写作 prompt
   - 不影响搜索 query 的基本安全形态

7. `preferredSources`
   - 保存为按主题分组的 JSON map，例如 `{"football":["uefa.com"],"tech":["openai.com"]}`
   - 只能在对应主题的定向搜索里使用，不能作为全局来源拼到所有主题
   - 搜索时只抽取域名生成 `site:<domain>`，RSS/路径仅作为用户来源记录保留
   - 不能出现 `site:openai.com 足球` 或 `site:uefa.com AI` 这类跨主题混用

## 三、全球栏目搜索词注意事项

这轮真实排障证明，全球栏目最容易触发搜索供应商风控。

优先使用的词：

- `国际新闻`
- `全球要闻`
- `宏观经济`
- `政策`
- `市场`
- `重要事件`

需要谨慎使用或避免直接放进基础 query 的词：

- `地缘冲突`
- `国际局势`
- `敏感事件`
- 过于尖锐的冲突导向表述

原则不是“永远不能写这些词”，而是：

- 基础 query 先用中性新闻检索词保证召回
- 更重的内容通过搜索结果本身体现
- 写作阶段再根据候选内容做整理

## 四、失败处理策略

当单条搜索 query 被供应商拦截时：

- 不要整次发送立即失败
- 记录失败日志，带上实际 query
- 继续尝试下一条回退 query
- 只有整个栏目所有回退 query 都失败且没有任何结果时，才让整次发送失败

日志至少应包含：

- 栏目 key
- 实际 query
- recencyFilter
- 供应商错误消息

## 五、写作 prompt 的边界

DeepSeek 写作 prompt 才是偏好表达的主要位置。

这里适合承载：

- 内容风格
- 偏好关键词优先级
- 排除关键词提醒
- 栏目权重倾向

这里不适合承载：

- 脱离搜索结果编造内容
- 改变固定 JSON schema
- 引导模型输出搜索结果里不存在的来源链接

必须保持的约束：

- 只输出合法 JSON
- 只使用搜索结果里已有的来源链接
- 栏目必须与用户选择的主题 key/title 对齐
- 内容风格可以变，结构不能乱

## 六、当前稳定做法

截至本文件写入时，当前较稳的设计是：

- 搜索阶段：
  - 用主题配置里的中性 query 模板
  - 多主题选择只切换基础 query 模板，不拼接用户自由文本
  - 用户关键词不直拼 query
  - 用户定向来源按主题取用，先跑 `site:` 定向 query，再跑中性 fallback query
  - 排除词在本地过滤
  - 关注词在本地排序
  - 只能保留能证明发布时间在滚动近 24 小时内的候选；无日期、旧日期、标题/摘要里出现旧年份的结果全部丢弃

- 写作阶段：
  - 显式告诉模型本次选择的主题栏目
  - 显式告诉模型当前栏目对应的关注关键词和全局排除关键词
  - 显式告诉模型内容风格
  - AI 偏好摘要只用于写作阶段的排序/表述参考，不进入外部搜索 query
  - 保持稳定 JSON schema，允许 sections 按用户主题变化

## 七、关键词记录与偏好问卷

用户偏好不应该依赖用户主动思考“我喜欢什么”。当前做法是把关键词维护为集中记录：

- `topic`
  - 例如：科技、政治、全球、足球、财经、商业、健康、旅游、科学、体育、文化、教育
- `keywordGroups`
  - 每个主题下面的板块，例如足球下的欧洲赛事、西甲、英超、德甲、中超与国家队
- `keywords`
  - 每个板块下面的具体选择，例如西甲下的巴萨、皇马、马竞

运行时主题配置在根目录 `config/topic-taxonomy.json`，主项目和 `article-source-hub` 都从这里读取。这个配置同时承担两个职责：

- 驱动前端 `/preferences` 问卷，让用户以选择题方式逐页完成偏好设置。
- 为每个主题保留中性的 `searchTerms`，用于构造外部搜索 query。

必须保持的边界：

- `keywordGroups.keywords` 可以进入 `selectedKeywordsByTopic`。
- 自定义关键词进入 `customKeywordsByTopic`。
- `includeKeywords` 只是派生兼容字段，不能作为主题归属的唯一依据。
- 预设关键词和自定义关键词只能影响对应主题的本地排序和写作 prompt，不能直接拼入智谱搜索 query。
- 每个主题页可以填写“常看的来源”，这些来源只归属于当前主题。
- 最终保存的来源仍写在 `preferredSources` 字段中，但字段内容是按主题分组的 JSON 字符串。
- 增加新主题或新关键词时，优先改 `config/topic-taxonomy.json`，不要在组件里硬编码第二份选项。

## 八、以后再改时的检查清单

如果以后要继续优化 prompt，先检查这几件事：

1. 有没有把用户自由输入重新直接拼进外部搜索 query？
2. 有没有把全球栏目 query 改回更尖锐、更敏感的词？
3. 单条 query 失败时，是否还会继续尝试回退 query？
4. 写作 prompt 是否仍然强约束“只基于搜索结果”？
5. 内容风格变化是否影响了 JSON schema 稳定性？
6. 新增偏好选项是否只维护在集中关键词记录里？
7. 用户来源是否仍然按主题隔离，没有被当成全局来源使用？
8. 预设关键词和自定义关键词是否仍然按主题保存，没有退回扁平 `includeKeywords` 作为真实来源？
