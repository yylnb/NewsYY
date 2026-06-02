# STYLE_DESIGN-2: 纸张编辑感 UI（简洁但有特点）

本文件总结本轮前端改版的视觉系统与信息架构取舍，目标是「简洁、低决策成本」同时「有记忆点」。

## 1. 视觉方向

- 基调：暖纸张底色 + 深墨色正文。
- 特色：酒红色（偏棕红）作为唯一强强调色，用于标题强调、分隔线、章戳/标记。
- 质感：轻网格纸纹理背景（不喧宾夺主），玻璃面板（偏纸张半透明）形成层次。
- 字体气质：大标题使用衬线（Display），正文使用无衬线（Sans），少量斜体/小写间距用于“编辑感”。

对应实现文件：

- `styles/design-tokens.css`：颜色 token、阴影、背景纸纹、玻璃面板基底。
- `app/globals.css`：具体组件样式与布局（导航、hero、segmented、列表、详情、预览等）。

## 2. 配色系统（Tokens）

核心 token（语义）：

- `--surface-page`：纸张底色（偏暖）
- `--surface-panel`：面板纸张（半透明）
- `--text-primary`：深墨色
- `--text-secondary`：次级文本（温和褐灰）
- `--color-tech`：酒红强调色（主 accent）

约束：

- 不做多彩主题，强调色只保留一个（酒红），其余颜色只用于语义状态（success/warning/error）且饱和度降低。
- 背景网格线使用极低透明度，避免“花哨”。

## 3. 信息架构（关键页面）

### 首页（Onboarding）

目标：降低决策成本。

- 未登录：只提供两个强动作
  - 「开始使用」（邮箱验证码入口）
  - 「查看示例」（成果预览锚点）
- 登录后：同页展开「偏好设置 / 发送今日晨报 / 成果预览」工作区。
- 开发测试能力保留，但折叠在 `details` 里，避免首屏噪音。

### 成果预览（Outcome Preview）

目标：看起来像“作品”，不是“占位示例”。

- 三栏结构不变，但加入编辑感的标记（短线、stamp）与卡片顶部强调线。
- 标题字体更偏 editorial，提升质感。

### 发送记录（History）

目标：密集但清晰，像“档案馆”。

- 页面 Intro 使用用户可理解的记录来源说明，不在普通用户主界面暴露 backend 地址。
- 列表与详情统一为同一套卡片系统，并用顶部短线强化层级。
- 列表状态显示为“发送成功 / 发送失败 / 发送中”，不直接展示 `sent`、`failed` 或 `brief_xxx` 这类内部标识。
- 记录详情默认展示发送状态、日期、完成时间和收件邮箱；Run ID、用户 ID、邮件 ID、错误码和后端地址折叠到技术信息里。
- 晨报默认只展示摘要版，每个栏目先显示 1 条，完整内容通过“展开完整晨报”查看。
- 移动端默认让记录详情优先可见，发送历史通过“展开详细记录”打开，并按 6 条分页。
- 修复 grid/stretch 导致列表区空白过大的布局问题：通过 `align-content/align-items` 限制拉伸行为。

### 偏好问卷（Preferences）

目标：把“用户自己想关键词”的负担改成“用户做选择题”。

- 偏好设置从首页内嵌表单独立为 `/preferences` 页面，首页只保留当前偏好摘要和入口。
- 问卷按页推进：
  - 第 1 页选择大主题，最多 5 个。
  - 后续每页只处理一个主题，例如科技、政治、足球。
  - 最后一页确认主题、关键词、内容风格和排除词。
- 关键词使用集中“关键词记录”配置：`topic -> keywordGroups -> keywords`。
- 每个主题内部按板块展示关键词，例如足球包含欧冠、西甲、英超、德甲、中超与国家队等板块。
- 每个主题页仍保留自定义关键词输入，但它是补充项，不再是主要操作。
- 每个主题页单独提供“常看的来源”逐条输入，用户通过 `+ 添加来源` 增加一项；不再在最终页提供全局来源输入，避免把科技站点用于足球搜索或把足球站点用于科技搜索。
- 侧栏持续显示步骤和已选关键词，帮助用户知道当前问卷进度。
- 最终页只汇总按主题分组后的来源，便于用户确认但不鼓励重新编辑全局文本。

### 管理后台（Admin Console）

目标：像“控制室”，不再是工程调试页。

- 增加页面 Intro（Control Room 文案 + backend 元信息卡片）。
- 卡片顶部短线统一，指标卡数字使用 display 字体提升气质。
- 仍保持信息密度（overview / health / sources / rated articles / send records / detail），但层级更稳。
- 后台增加固定锚点导航，避免信息变多后只能长距离滚动查找。
- 发送记录改为“选中某次发送 -> 对应失败日志 -> 记录详情与手动重发”的同一区域工作流，避免最近发送、失败日志和详情割裂。

## 4. 组件语言（可复用）

- 导航：`site-nav` + `brand-lockup` + `env-chip`
- 普通用户页面导航统一为「首页 / 偏好设置 / 发送记录 / 账号管理」；`/admin` 保留地址和令牌鉴权，但不在普通导航里显式暴露。
- 玻璃面板：`glass-panel`（与 `.panel` 同样式基底）
- 分段按钮：`segmented-grid` + `segment-button`（替代 `<select>`，更 user-friendly）
- 卡片装饰：顶部短线（`::before`）+ 章戳（outcome stamp）
- 列表行：`history-row`（hover/active 时只做轻阴影与边框强调）

## 5. 交互与可用性规则

- 锚点跳转：为 `#signup/#preferences/#send/#sample` 增加 `scroll-margin-top`，避免被 sticky nav 遮挡。
- Hover 动效：只做轻微 `translateY(-1px)` + border/shadow 强化，避免浮夸。
- 移动端：保持 hero 大标题存在，但缩放到不溢出；导航变为单列并允许横向滚动链接。
- React 列表 key 必须使用稳定身份字段，例如 source URL、文章 ID 或 run ID；不要使用 AI 生成标题、摘要或标签作为唯一 key。

## 6. 本轮改动涉及的核心文件

- `components/BriefingConsole.tsx`
- `components/PreferenceWizard.tsx`
- `app/preferences/page.tsx`
- `components/HistoryConsole.tsx`
- `components/AdminConsole.tsx`
- `config/topic-taxonomy.json`
- `lib/brief/topic-config.ts`
- `styles/design-tokens.css`
- `app/globals.css`
