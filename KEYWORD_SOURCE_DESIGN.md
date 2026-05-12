# KEYWORD SOURCE DESIGN

## 目标

这份文档单独记录“关键词隐式来源”的设计约束，解决两个现实问题：

- 外部搜索引擎不稳定，很多主题即使关键词选得合理，也未必能拿到近 24 小时的高质量新闻。
- 用户更擅长“选择自己关心的实体”，不应该再承担“我该填哪个站点”的工作。

目标不是把所有关键词都变成 query，而是把一部分明确实体词升级为“定向来源信号”。

## 核心原则

### 1. 只给实体词挂隐式来源

允许挂隐式来源的关键词应满足：

- 能明确指向单一组织、球队、机构、公司、产品或赛事
- 能稳定对应少量高质量来源

典型例子：

- `OpenAI -> openai.com/blog`
- `Anthropic -> anthropic.com/news`
- `巴萨 -> fcbarcelona.com`
- `美联储 -> federalreserve.gov/newsevents`

默认不挂隐式来源的词：

- `AI`
- `能源`
- `宏观经济`
- `足球新闻`

这类词过于宽泛，强行绑定来源只会让查询过窄。

### 2. 隐式来源不是唯一来源

搜索优先级固定为：

1. 用户显式定向来源
2. 关键词隐式来源
3. 主题默认来源
4. 主题通用 fallback

原因：

- 隐式来源质量高，但覆盖不稳定
- 某个官方站当天可能没有更新
- 主题不能因为一个实体关键词没有更新就彻底空掉

### 3. `site:` 只是过渡方案

第一版允许在配置里写路径级来源，例如：

- `openai.com/blog`
- `anthropic.com/news`

但当前 `site:` 搜索阶段只能降级成域名搜索：

- `site:openai.com`
- `site:anthropic.com`

因此路径级精确抓取不应视为已完成。后续应由：

- `rss`
- `pageFeed`

这两类 provider 接管。

## 数据结构

建议关键词元数据集中维护，和问卷展示配置分开：

```ts
type TopicKeyword = {
  label: string;
  aliases?: string[];
  kind?: "entity" | "generic";
  implicitSources?: Array<{
    type: "site" | "rss";
    value: string;
    priority?: number;
  }>;
};
```

说明：

- `label` 是前端展示和偏好保存的主词
- `aliases` 用于把 `includeKeywords` 中的别名归并到同一实体
- `kind` 决定该词是否允许参与来源定向
- `implicitSources` 用于声明来源候选，支持 `site` 和 `rss`

## 日志与后台可见性

后台必须能回答“为什么这个主题没有结果”。

因此每个主题的搜索元信息至少要包含：

- 命中的隐式关键词列表
- 命中的隐式来源列表
- 用户显式来源请求次数
- 隐式来源请求次数
- 主题默认来源请求次数
- fallback 请求次数
- 新鲜结果数
- 旧闻丢弃数
- 无日期丢弃数

## 典型示例

- 科技/AI 主题：
  - `OpenAI -> openai.com/blog`
  - `Anthropic -> anthropic.com/news`
  - `GitHub -> github.blog`

- 足球主题：
  - `欧冠 -> uefa.com/uefachampionsleague`
  - `巴萨 -> fcbarcelona.com`
  - `皇马 -> realmadrid.com`

- 财经/全球主题：
  - `美联储 -> federalreserve.gov/newsevents`
  - `央行 -> pbc.gov.cn`

## 后续扩展

未来 provider 应允许同一主题混合使用多种来源：

- `siteSearch`：外部搜索引擎 + `site:`
- `rss`：官方 RSS
- `pageFeed`：固定新闻页/公告页

策略上，优先把高价值实体逐步从 `site:` 升级为 `rss/pageFeed`，而不是继续堆更多域名。
