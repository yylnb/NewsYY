# Article Source Hub 架构设计

## 设计原则

### 1. 来源和关键词解耦

不要为每个关键词单独维护公众号列表。

正确模型是：

```text
来源负责产出文章
文章负责承载内容
标签负责连接关键词
```

例如：

```text
机器之心公众号 -> 采集文章 A
文章 A -> 被标记为 OpenAI、Sora、AI 视频
用户关键词 OpenAI -> 命中文章 A
```

这样来源可以持续扩展，关键词也可以持续扩展，二者不需要强绑定。

### 2. 采集链路和查询链路分离

采集链路允许慢、允许重试、允许部分失败。

查询链路必须快、稳定、可预测。

因此，不应该在用户生成晨报时临时调用微信公众号接口抓文章。应该提前采集入库，晨报生成时只查本地数据库。

### 3. 微信公众号作为采集源，不作为实时搜索源

wechat-article-exporter 可以用于拉取指定公众号文章列表和正文，但它依赖公众号后台登录态，`X-Auth-Key` 有有效期，也可能受微信接口限制。

所以它适合作为后台定时采集工具，不适合作为用户请求路径上的强依赖。

### 4. 本地文章库优先，搜索 API 补充

日报生成时推荐顺序：

```text
本地文章库命中
  ↓ 不足
搜索 API 补充
  ↓
结果统一去重和排序
```

这样既有稳定来源，也保留全网发现能力。

## 组件划分

### Source Registry

来源注册中心。

负责保存所有可信来源配置，例如：

- 官网页面
- RSS feed
- 微信公众号
- 搜索 API 查询模板
- 媒体网站

来源配置示例：

```json
{
  "id": "wechat_jiqizhixin",
  "name": "机器之心",
  "type": "wechat",
  "enabled": true,
  "priority": 80,
  "config": {
    "accountName": "机器之心",
    "fakeid": "xxx"
  }
}
```

### Collectors

采集器。

每种来源类型对应一个 collector：

- `rssCollector`
- `webPageCollector`
- `wechatCollector`
- `searchApiCollector`

Collector 的职责是把外部来源返回的数据转换成统一的 `RawArticleCandidate`。

```ts
type RawArticleCandidate = {
  sourceId: string;
  sourceType: string;
  title: string;
  url: string;
  publishedAt?: string;
  author?: string;
  rawSummary?: string;
  rawContent?: string;
  rawPayload?: unknown;
};
```

### Normalizer

规范化层。

负责统一字段、清理文本、标准化 URL 和发布时间。

主要工作：

- 标题去空格
- URL 去跟踪参数
- 发布时间转 UTC
- 来源名称标准化
- 摘要裁剪
- 生成内容指纹

### Deduplicator

去重层。

同一篇文章可能通过多个来源出现，例如官网 RSS 和搜索 API 同时返回同一链接。

去重策略可以分层：

1. URL 精确去重
2. canonical URL 去重
3. 标题相似度去重
4. 标题 + 发布时间 + 来源组合去重

最终每篇文章应该有一个稳定的 `dedupeKey`。

### Content Extractor

正文提取层。

不是所有场景都需要全文。建议分级：

- 只保存标题和摘要
- 保存正文文本
- 保存 Markdown
- 保存 HTML 快照，可选

微信公众号正文可以通过 wechat-article-exporter 的 download API 获取。普通网页可以后续接入 Readability、trafilatura 或类似工具。

### Tagger

标签层。

负责给文章打标签。建议分两层：

#### 规则标签

根据关键词字典直接匹配。

例如：

```text
OpenAI -> OpenAI, ChatGPT, Sora, GPT-5
NVIDIA -> NVIDIA, GPU, CUDA, AI 算力
美联储 -> Fed, FOMC, 利率
```

优点是便宜、稳定、可解释。

#### AI 标签

让模型根据标题、摘要、正文判断文章属于哪些关键词或主题。

例如模型可以识别：

```text
标题没有 OpenAI，但正文讨论 ChatGPT 产品更新
```

AI 标签应该保存置信度和原因，避免黑箱。

### Article Index

文章检索层。

提供查询能力：

- 按关键词查
- 按主题查
- 按来源查
- 按时间查
- 按来源权重排序
- 按新鲜度排序
- 按标签置信度排序

### Public API

对上层产品暴露 API。

推荐最小接口：

```http
GET /api/articles/search?keyword=OpenAI&since=24h&limit=20
GET /api/articles/by-tag?tag=OpenAI&since=24h
GET /api/sources
POST /api/collect/run
```

NewsYY-v2 只需要调用文章查询接口，不需要知道底层来源是微信、RSS 还是搜索 API。

## 推荐数据流

```text
Cron Scheduler
  ↓
Source Registry
  ↓
Collectors
  ↓
Raw Candidates
  ↓
Normalizer
  ↓
Deduplicator
  ↓
Article Table
  ↓
Content Extractor
  ↓
Rule Tagger
  ↓
AI Tagger
  ↓
ArticleTag Table
  ↓
Search API
  ↓
NewsYY-v2
```

## 和 NewsYY-v2 的关系

NewsYY-v2 当前职责：

- 用户偏好
- 每日晨报生成
- DeepSeek 生成摘要
- 邮件发送
- 历史记录

Article Source Hub 职责：

- 收集文章
- 打标签
- 提供候选内容

二者通过 API 连接：

```text
NewsYY-v2 -> Article Source Hub -> Articles
```

NewsYY-v2 不应该直接依赖 wechat-article-exporter，也不应该保存微信登录态。

