# EXPERIENCE: 本轮开发经验记录

## 案例 1：文档读取乱码

### 尝试

最初直接用 PowerShell `Get-Content` 读取项目 Markdown 文档。

### 碰壁

终端输出出现中文乱码，导致项目目标、接口约定和样式规范无法可靠判断。

### 纠正

改用：

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Get-Content -Encoding utf8 <file>
```

### 成功

文档内容恢复正常，确认了第 0 版和第 1 版边界，避免基于乱码内容误做实现。

### 经验

中文 Markdown 在 Windows PowerShell 中需要显式处理 UTF-8 输出。以后读取中文文档时应优先使用 `-Encoding utf8`。

## 案例 2：PowerShell 中 `npm` 被执行策略拦截

### 尝试

直接运行：

```powershell
npm -v
```

### 碰壁

PowerShell 报错，提示 `npm.ps1` 被执行策略禁止加载。

### 纠正

改用：

```powershell
npm.cmd -v
```

### 成功

成功确认 npm 版本，并继续安装和运行项目脚本。

### 经验

Windows 上如果 PowerShell 拦截 `npm.ps1`，优先使用 `npm.cmd`。这比修改系统执行策略更局部、更安全。

## 案例 3：误判 Next 构建问题为项目问题

### 尝试

完成第 0 版后运行 `next build` 做完整验证。

### 碰壁

构建失败，提示 Next SWC 二进制被占用或无法加载。期间还出现过 npm 安装超时、SWC wasm 包不完整等现象。

### 纠正

进一步区分了两件事：

- `npm run dev` 是开发服务器运行验证。
- `next build` 是生产构建验证。

用户本机实际运行 `npm run dev` 成功，页面和接口也可访问，说明代码并非无法运行。

### 成功

把问题归类为当前执行环境里的 SWC/安装状态问题，而不是业务代码问题。随后继续推进独立后端和真实 AI 链路。

### 经验

本地代理环境里的构建失败不一定等于用户机器不可运行。遇到构建工具链问题时，应拆分验证层次：类型检查、模块导入、开发服务器、生产构建分别判断。

## 案例 4：前后端同端口不符合部署预期

### 尝试

最初使用 Next App Router 的 `app/api/*` 实现后端接口。

### 碰壁

用户明确表示不想让前端和后端运行在同一个端口，希望部署时更清晰地拆分。

### 纠正

删除 Next 内置 API 路由，新增独立 Node 后端：

- `backend/server.ts`
- `npm run dev:backend`
- `BACKEND_PORT=3001`
- `NEXT_PUBLIC_API_BASE_URL=http://localhost:3001`
- `FRONTEND_ORIGIN=http://localhost:3000`

### 成功

前端运行在 `3000`，后端运行在 `3001`，用户测试发送成功。

### 经验

如果项目后续要独立部署，早期就拆分前后端运行边界更清晰。Next 内置 API 适合快速原型，但未必符合用户的部署模型。

## 案例 5：智谱搜索结果不足导致链路过早失败

### 尝试

第 1 版接入智谱搜索后，要求每个栏目至少拿到 3 条搜索结果，否则直接失败。

### 碰壁

真实测试时，智谱 API 已被调用，但页面返回：

```text
智谱搜索失败：科技/全球 栏目搜索结果不足 3 条
```

用户指出页面几乎一秒钟就失败，不符合对搜索和 DeepSeek 整理耗时的预期。

### 纠正

先增加搜索回退：

- 第一轮：最近 24 小时 + 精确主题。
- 第二轮：最近 24 小时 + 放宽主题。
- 第三轮：取消时间过滤 + 放宽主题。
- 对结果做去重合并。

随后继续调整失败条件：

- 不再要求每栏必须 3 条。
- 只要栏目有 1 条以上结果，就继续交给 DeepSeek。
- 只有栏目完全没有结果时才判定搜索失败。
- DeepSeek 输出校验也从每栏 3 到 5 条放宽为 1 到 5 条。

### 成功

用户再次测试后确认真实邮件发送成功。

### 经验

外部搜索 API 的返回数量不稳定，不能把内容质量目标当成硬中断条件。第一版应优先跑通链路，内容密度不足可以降级处理、记录日志、后续优化。

## 案例 6：PowerShell 不支持当前写法中的 `&&`

### 尝试

为了快速提交，尝试运行：

```powershell
git add <files> && git commit -m "<message>"
```

### 碰壁

当前 PowerShell 环境报错，提示 `&&` 不是有效语句分隔符。

### 纠正

改为分两条命令执行：

```powershell
git add <files>
git commit -m "<message>"
```

### 成功

提交成功完成。

### 经验

在这个 Windows PowerShell 环境中，避免使用 shell 连接符组合关键命令。提交、安装、验证等步骤应拆成独立命令执行。

## 案例 7：历史页显示 0 条，但真实邮件已经成功发送

### 尝试

第 2 版接入 PostgreSQL 和 Prisma 后，用户完成了 `db:migrate`，并且真实测试中 QQ 邮箱已经成功收到晨报邮件，于是进一步打开 `/history` 查看发送记录。

### 碰壁

历史页显示 `RECORDS 0` 与“暂无发送记录”，看起来像是数据库写入失败。但继续排查发现：

- 迁移已成功，数据库可连接。
- 邮件真实发送成功。
- 直接访问 `http://localhost:3001/api/send-records` 仍返回空数组。

这说明问题不在前端页面，也不在数据库结构本身。

### 纠正

继续把排查范围拆开：

- 先直接读取 PostgreSQL，确认表内实际数据。
- 再直接调用 `createSendRecord()` 和 `sendDailyBrief()`，确认代码本身可以写库。
- 最后对比数据库直读结果与 `3001` 后端接口返回结果。

最终定位为：

- `3001` 上运行的是旧的后端进程。
- 旧进程没有加载当前 `.env` 里的 `DATABASE_URL`。
- 所以邮件发送链路继续成功，但发送记录支线被静默跳过。

随后做了两项修正：

- 重启后端进程，让它重新加载最新环境变量。
- 修改历史接口：缺少 `DATABASE_URL` 时不再返回空数组，而是返回明确错误。

### 成功

后端重启后，`/api/health` 显示 `database: configured`，`/api/send-records` 可以正确读取 PostgreSQL 中的记录，用户再次测试后确认历史页功能正常。

### 经验

当“主流程成功、旁路功能为空”同时出现时，不要直接假设数据库写入代码有问题。应先区分：

- 代码是否能独立写库。
- 当前运行中的服务进程是否加载了最新环境。
- 页面拿到的空结果，究竟是业务空数据，还是错误被伪装成空数据。

对历史、日志、监控这类读取接口，缺少关键配置时应显式报错，而不是返回一个误导性的空列表。

## 案例 8：第三版定时任务不能只复用网页按钮逻辑

### 尝试

第三版目标是每天自动发送，最直接的想法是用 cron 调用现有发送接口或发送函数。

### 风险

如果每次重试都生成新的 `runId`，Resend 的幂等键也会随之变化。这样一旦出现“邮件实际已发出，但本地流程没有成功记录”的边界情况，后续重试可能造成同一天同一邮箱收到重复晨报。

### 纠正

定时任务脚本独立放在 `scripts/send-scheduled-brief.ts`，但内部继续复用第 1 版的搜索、生成、发送逻辑。脚本额外负责：

- 使用 `SCHEDULED_RECIPIENT_EMAIL`，未配置时回退到 `TEST_RECIPIENT_EMAIL`。
- 发送前查询当天北京时间内是否已有成功记录。
- 对搜索、生成、发送阶段失败做有限重试。
- 为同一天同一收件人生成稳定的 Resend `Idempotency-Key`。
- 缺少 `DATABASE_URL` 时直接失败，不在无法去重的状态下自动发送。

### 成功

第三版的自动发送边界独立于前端页面，cron 可以直接执行 `npm run send:scheduled`。同一天同一邮箱已有成功记录时，脚本会跳过发送并输出可追踪日志。

### 经验

自动化任务和人工按钮的风险不同。人工按钮可以接受即时反馈，定时任务必须优先保证幂等、可追踪和失败可重试；否则“提升稳定性”的版本反而可能引入重复发送。

## 案例 9：定时脚本返回 skipped，不代表失败

### 尝试

第三版脚本完成后，直接执行：

```powershell
npm run send:scheduled
```

### 现象

脚本返回：

```json
{
  "ok": true,
  "status": "skipped",
  "reason": "already_sent"
}
```

表面上看它没有再次发信，容易误判成“脚本没工作”。

### 判断

这不是失败，而是第三版目标中的正确行为。脚本先检查“当天北京时间内同一邮箱是否已经成功发送”，如果已发过，就应当跳过，避免重复发送。

### 成功

返回 `ok: true` 说明脚本执行成功；`status: "skipped"` 说明同日去重命中；`existingRunId` 提供了已发送记录的追踪线索。

### 经验

自动化任务的成功结果不只有一种。对第 3 版来说：

- `status: "sent"` 是成功发送
- `status: "skipped"` 且 `reason: "already_sent"` 是成功去重

只要返回 `ok: true`，就应该按“任务执行成功”来理解，再结合 `status` 判断是“已发送”还是“已跳过”。

## 案例 10：新增 Prisma 模型后需要重新生成 Client

### 尝试

第四版新增 `User`、`EmailLoginCode`、`UserSession`，并给 `SendRecord` 增加 `userId` 后，直接进入类型验证前先执行：

```powershell
npm.cmd run db:generate
```

### 碰壁

第一次执行失败，Prisma 需要下载 Windows 下的 schema engine，但当前默认沙箱网络受限，报错指向 `binaries.prisma.sh`。

### 纠正

按权限流程重新执行同一条命令，并明确说明需要下载 Prisma engine。

### 成功

Prisma Client 成功生成，随后 `npm.cmd run typecheck` 可以识别新增模型和字段。

### 经验

新增或修改 Prisma schema 后，不要只改迁移文件；需要同步执行 `db:generate`。如果失败原因是 Prisma engine 下载受限，应按网络权限流程处理，而不是绕过生成步骤继续写依赖新模型的 TypeScript。

## 案例 11：数据库迁移需要确认目标库

### 尝试

第 5 版新增用户偏好字段后，尝试执行：

```powershell
npm.cmd run db:migrate
```

### 碰壁

沙箱内第一次执行仍然因为 Prisma engine 下载受限失败。按流程申请授权后，安全审核拒绝了迁移操作，因为 `prisma migrate dev` 会修改数据库结构，而当前上下文无法证明 `DATABASE_URL` 一定指向安全的本地开发库。

### 纠正

没有绕过审核，也没有尝试用其他方式间接修改数据库。保留迁移文件和已生成的 Prisma Client，继续完成类型检查、模块导入和生产构建验证；数据库迁移留给用户在确认目标库后执行。

### 成功

第 5 版代码通过：

- `npm.cmd run db:generate`
- `npm.cmd run typecheck`
- 后端模块导入验证
- 定时脚本模块导入验证
- `npm.cmd run build`

同时明确记录：迁移尚未应用到数据库，端到端偏好保存验证需要等用户确认数据库后再做。

### 经验

`db:generate` 只生成客户端，风险主要是下载工具链；`db:migrate` 会改数据库结构，风险边界不同。以后遇到迁移命令时，应先确认 `DATABASE_URL` 指向本地或安全开发库，再执行迁移；如果权限审核拒绝，应停止并把手动迁移步骤清楚交给用户。

## 案例 12：用户关键词不能直接拼进外部搜索提示词

### 尝试

第 5 版刚接入偏好设置时，把用户填写的“关注关键词”直接拼接到每个智谱搜索 query 后面，希望让搜索阶段更贴近用户兴趣。

### 碰壁

真实测试时，即使用户填写的是“机器人、巴萨、全球”这类看上去正常的词，发送也会失败，返回：

```text
智谱搜索失败：系统检测到输入或生成内容可能包含不安全或敏感内容
```

### 纠正

把“关注关键词”的作用范围从搜索 query 收缩到两处：

- 本地候选结果排序
- DeepSeek 写作 prompt 的优先级说明

不再把用户关键词直接发给智谱搜索接口。

### 成功

搜索 query 恢复成稳定的新闻检索词，偏好仍然可以通过候选结果排序和写作阶段生效，避免了“正常偏好词把搜索接口打成半指令式 prompt”的问题。

### 经验

外部搜索 API 更接近“关键词检索”而不是“可自由指令化的提示词接口”。用户偏好如果直接拼进搜索词，容易把原本稳定的查询语句变成供应商风控不友好的混合提示。以后应优先把偏好放在：

- query 模板选择
- 搜索结果过滤
- 搜索结果排序
- 写作 prompt

而不是无约束地直接拼接到供应商搜索词末尾。

## 案例 13：全球新闻搜索词需要避免高风险表述

### 尝试

在移除用户关键词直拼后，继续使用全球栏目原有的固定搜索词，例如：

- `国际政治`
- `地缘冲突`
- `国际局势`

### 碰壁

真实发送仍然被智谱拦截，说明问题不只在用户关键词，也在固定 query 本身。全球栏目词组虽然对人类来说合理，但对供应商风控来说可能过于接近敏感事件检索。

### 纠正

把全球栏目 query 改成更中性的新闻检索词，例如：

- `国际新闻`
- `宏观经济`
- `政策`
- `市场`
- `全球要闻`

同时调整回退策略：单条 query 被拦截时，记录日志并继续尝试下一条回退 query，而不是整次发送立即失败。

### 成功

用户再次测试后确认发送成功，说明更中性的全球栏目搜索词配合回退机制可以绕开这类供应商风控问题。

### 经验

同一类产品目标下，“对人类编辑来说准确的词”不一定等于“对外部搜索供应商最稳的词”。尤其是全球新闻栏目，应该优先选择：

- 新闻领域词
- 宏观和市场词
- 政策与公开事件词

尽量避免一开始就用更尖锐、冲突导向或高敏事件导向的词。如果必须覆盖更重的新闻，应优先靠搜索结果内容和写作阶段体现，而不是直接把高风险词放进基础 query。

## 案例 14：第六版后台先复用现有表，而不是先推进新迁移

### 尝试

第六版目标包含后台管理、失败日志和手动重发。最直觉的想法是先给 `SendRecord` 增加“重发来源”“运营备注”“管理员 ID”等字段，再围绕新字段做后台页面。

### 风险

前一轮已经明确记录过：当前环境下数据库迁移要先确认 `DATABASE_URL` 指向安全开发库，不能把“想做后台”直接等同于“现在就适合改库”。如果第六版一开始就依赖新迁移，会把整个版本卡在数据库确认上，反而延后最需要的可观测性补强。

### 纠正

第六版先做“不新增 Prisma 迁移”的最小闭环：

- 直接聚合现有 `User` 和 `SendRecord` 得到用户数、成功率和失败日志。
- 手动重发直接复用历史记录里的 `briefJson`，而不是重新搜索和生成。
- 管理员鉴权单独使用 `.env` 中的 `ADMIN_API_TOKEN`，不改普通用户认证模型。

### 成功

这样可以在不触碰数据库结构的前提下，先把 `/admin` 页面、管理接口、失败日志和后台重发能力落地，并且保持与前五版链路兼容。

### 经验

当新版本的核心目标是“提升运营能力和可观测性”时，优先判断能否复用现有数据结构先交付最小闭环。数据库演进应该服务于已验证的管理需求，而不是反过来把后台可用性绑死在新迁移上。

## 案例 15：PowerShell 后台启动进程失败（PATH 键冲突）

### 尝试

在 PowerShell 中用 `Start-Process` 后台启动 Next.js 开发服务，并尝试重定向日志。

### 碰壁

`Start-Process` 直接报错，提示字典中关键字冲突（`Path` / `PATH`），导致进程无法启动，日志文件也不会生成。

### 纠正

改用 `cmd.exe /c start /B ...` 的方式在后台启动，并把输出重定向到 `C:\\tmp\\*.log`，避免触发 PowerShell 参数/环境键冲突。

### 成功

前端开发服务可稳定启动并输出监听地址，后续可以继续做浏览器端视觉验证。

### 经验

在这个 Windows PowerShell 环境里，涉及后台进程 + 重定向时，优先用 `cmd.exe start /B` 方式更稳；必要时直接调用 `node` + `next` 的可执行入口，避免被 `npm`/PowerShell 行为差异影响。

## 案例 16：内置浏览器插件超时，切换到 Chrome DevTools 完成验证

### 尝试

使用内置 Browser 插件（IAB）打开 `http://localhost:3000` 并截图验证 UI 改版效果。

### 碰壁

Browser 插件初始化阶段多次超时，无法获取页面控制权，影响验证节奏。

### 纠正

改用 Chrome DevTools 工具打开本地页面并截图/快照核对，同时继续使用 `npm run typecheck` / `npm run build` 做工程侧验证。

### 成功

完成首页（桌面/移动）、发送记录页、管理后台页的可视化核对，确认布局与交互状态符合预期。

### 经验

UI 验证要优先保证“可用的验证通道”。当首选浏览器自动化通道不稳定时，应快速切换到可用的浏览器工具，避免被工具链卡住。

## 案例 17：构建后 Dev Server 出现 stale chunk，需清理 .next 并重启

### 尝试

在 `next dev` 运行期间执行了 `next build`，随后继续用同一个 dev server 刷新页面验证。

### 碰壁

浏览器出现运行时错误（找不到 chunk，例如 `Cannot find module './833.js'`），属于 dev server 与 `.next` 构建产物不一致导致的 stale 状态。

### 纠正

停止占用端口的 dev 进程，删除项目内 `.next` 目录后重启 `next dev`，再刷新页面验证。

### 成功

页面恢复正常渲染，历史页与后台页可以稳定打开，继续完成视觉验收。

### 经验

在本地开发验证中，`next build` 会重写 `.next` 产物；当 dev server 正在运行时可能导致 chunk 不一致。遇到这类错误，优先“停服务 -> 清缓存(.next) -> 重启”。

## 案例 18：独立子项目的 Prisma schema 不能直接复用主项目 public schema

### 尝试

在 `article-source-hub` 子项目里复用 NewsYY-v2 的 `DATABASE_URL`，直接运行：

```powershell
npm.cmd run db:push
```

### 碰壁

Prisma 提示即将删除 `EmailLoginCode`、`SendRecord`、`User`、`UserSession` 等主项目表。原因是 Article Source Hub 的 Prisma schema 只有自己的模型，但目标还是主项目的 `public` schema，Prisma 会认为 public 里不属于当前 schema 的表都应该被移除。

### 纠正

把 Article Source Hub 改为使用同一个 PostgreSQL database 下的独立 schema：

```text
article_source_hub
```

并在 Prisma schema 中显式声明：

```prisma
schemas = ["article_source_hub"]
@@schema("article_source_hub")
```

运行时也把数据库 URL 强制补成 `schema=article_source_hub`。

### 成功

`db:push` 只同步 `article_source_hub` schema，不再触碰 NewsYY-v2 的 `public` 表；`seed`、`collect`、查询 API 都能正常使用独立表。

### 经验

同库多项目共存时，不能只靠“子项目有自己的 Prisma 文件”来保证隔离。需要在 datasource、运行时连接和模型层面都明确 schema 边界，尤其是执行 `db push` 前要认真看数据丢失提示。

## 案例 19：Prisma URL schema 参数不足以让客户端查询非 public 表

### 尝试

先把数据库 URL 改成：

```text
...?schema=article_source_hub
```

然后重新 `db:push`、`generate`，再运行 `seed` 和 `collect`。

### 碰壁

`db:push` 显示 schema 已经同步到 `article_source_hub`，但运行时 Prisma Client 仍然查询 `public.Source`，导致 `The table public.Source does not exist`。

### 纠正

在 `prisma/schema.prisma` 中启用 Prisma multi-schema 写法：

```prisma
datasource db {
  provider = "postgresql"
  schemas  = ["article_source_hub"]
}
```

并给每个模型补上：

```prisma
@@schema("article_source_hub")
```

### 成功

重新生成 Prisma Client 后，`seed` 成功写入默认来源和标签，`collect` 能在独立 schema 中创建 `CollectionRun` 和 `Article` 数据。

### 经验

Prisma 运行时是否查 `public`，不能只看连接 URL。使用多 schema 时，应优先用 Prisma 的显式 schema 标注，让生成的 client 和数据库实际结构保持一致。

## 案例 20：微信文章列表字段名和预期不一致导致采集为 0

### 尝试

WeChat collector 最初兼容了常见字段：

```text
app_msg_list
list
items
data.app_msg_list
data.list
data.items
```

### 碰壁

调用 `wechat-article-exporter` 成功返回 HTTP 200，但采集结果是：

```text
fetchedCount: 0
```

直接检查 exporter 的 `/api/public/v1/article` 返回后发现，真实文章数组字段是：

```text
articles
```

### 纠正

把 `articles` 和 `data.articles` 加入兼容字段，同时把 `author_name` 纳入作者字段读取。

### 成功

重新采集 `央视新闻` 后成功拉到 22 篇文章：

```text
fetchedCount: 22
insertedCount: 22
```

重复采集时变成：

```text
insertedCount: 0
updatedCount: 22
```

说明采集和去重都正常。

### 经验

接第三方或旁路项目 API 时，不要只按文档或直觉猜字段名。第一轮应直接打印 top-level keys 和首条样例，再写兼容解析；否则容易出现“请求成功但业务数据为空”的假成功。

## 案例 21：本机 127.0.0.1 与云服务器 127.0.0.1 不是同一个地址

### 尝试

Article Source Hub 配置：

```env
WECHAT_EXPORTER_BASE_URL=http://127.0.0.1:3100
```

然后在本机运行采集。

### 碰壁

采集报错：

```text
connect ECONNREFUSED 127.0.0.1:3100
```

原因是本机的 `127.0.0.1:3100` 没有服务；真正的 `wechat-article-exporter` 运行在云服务器上。

### 纠正

通过 FinalShell 配置本地端口转发：

```text
本机 127.0.0.1:3100 -> 云服务器 127.0.0.1:3100
```

这样本机 Chrome 和本机 Article Source Hub 都可以通过 `127.0.0.1:3100` 访问云服务器上的 exporter。

### 成功

端口转发建立后，Article Source Hub 成功调用 exporter，微信公众号采集链路跑通。

### 经验

`127.0.0.1` 永远指当前机器。跨机器调本机端口时，要么使用远端公网/内网地址，要么明确建立 SSH/FinalShell 隧道。调试日志里出现 `ECONNREFUSED 127.0.0.1:端口` 时，第一步应确认服务到底跑在哪台机器。

## 案例 22：PowerShell JSON 显示乱码不代表 API 返回乱码

### 尝试

用 PowerShell `Invoke-RestMethod` 调 Article Source Hub 搜索接口，并通过 `ConvertTo-Json` 查看结果。

### 碰壁

返回中的中文标题和来源名显示为乱码，容易误判为 API 编码错误或数据库写入乱码。

### 纠正

改用 Node `fetch` 读取同一个接口，并直接 `JSON.stringify` 输出。

### 成功

确认 API 实际返回是正常中文，例如：

```text
为什么“玩”的时候，会有愧疚感？
央视新闻
```

乱码只发生在 PowerShell 输出显示层。

### 经验

Windows PowerShell 中的中文显示问题不能直接等同于接口或数据库编码问题。遇到 JSON 中文乱码时，应换一个 UTF-8 可靠的客户端交叉验证，比如 Node fetch、浏览器或 curl，并区分“传输内容错误”和“终端显示错误”。

## 案例 23：新增主项目迁移前先确认 `.env` 里是否真有 `DATABASE_URL`

### 尝试

按主题拆分用户关键词偏好后，主项目新增了 `selectedKeywordsJson` 和 `customKeywordsJson` 两个 JSONB 字段。完成 schema 和迁移文件后，准备判断是否可以直接执行：

```powershell
npm.cmd run db:migrate
```

### 碰壁

先用脱敏脚本读取根目录 `.env`，发现当前文件里没有可读取的 `DATABASE_URL`。如果此时继续执行迁移，要么 Prisma 直接失败，要么容易让人误以为迁移已经应用。

### 纠正

只执行低风险的客户端生成和类型检查：

```powershell
npm.cmd run db:generate
npm.cmd run typecheck
```

同时明确记录：迁移文件已经创建，但数据库结构尚未修改，需要等 `.env` 中 `DATABASE_URL` 指向本地或安全开发库后再执行 `db:migrate`。

### 成功

代码通过 Prisma Client 生成和 TypeScript 类型检查，`feat: split keyword preferences by topic` 提交完成；数据库迁移边界也被写入 README、PLAN 和本轮历史记录，避免后续误判“代码已提交”等于“数据库已升级”。

### 经验

新增 Prisma 迁移后，第一步不是直接跑迁移，而是确认当前进程实际会读到哪个数据库 URL。`db:generate` 可以先做代码侧验证；`db:migrate` 只有在目标库明确时才执行，并且文档里要写清楚迁移是否已经应用。

## 案例 24：定时脚本不是常驻定时器，Linux 自动化要交给 cron

### 尝试

按用户发送时间改造完成后，容易把 `npm run send:scheduled` 理解成“启动一次后每天自动发”的后台服务。

### 碰壁

实际代码里 `send:scheduled` 是一次性 Node 脚本：执行一次，扫描 active 用户，判断 `scheduledSendTime`、同日去重和失败重试，然后进程退出。它不会常驻内存，也不会自己等到明天再运行。

### 纠正

把生产运行拆成两类：

- 前端、主后端、Article Source Hub 是常驻服务，用 PM2 或 systemd 托管。
- 采集和发送扫描是定时任务，用 Linux cron 自动调用。

推荐生产 cron：

```cron
0 21 * * * cd /path/to/NewsYY-v2 && /usr/bin/npm run collect:sources >> /path/to/NewsYY-v2/logs/article-collect.log 2>&1
*/5 * * * * cd /path/to/NewsYY-v2 && /usr/bin/npm run send:scheduled >> /path/to/NewsYY-v2/logs/scheduled-brief.log 2>&1
```

其中第一条按 UTC 服务器时区换算为北京时间 05:00；如果服务器时区是 `Asia/Shanghai`，则采集任务写 `0 5 * * *`。

### 成功

定时链路被明确为“05:00 采集入库评分打标 + 每 5 分钟扫描到点用户发送”。`send:scheduled` 可以用于手动测试一次定时发送逻辑，但真正无人值守运行依赖 cron。

### 经验

一次性脚本和常驻服务的运行模型必须在文档里写清楚。命令名里有 `scheduled` 不代表它自带调度循环；如果需要每天自动运行，应使用系统级调度器，并让业务脚本保持幂等和可重复扫描。

## 案例 25：数据模型有四维字段，不代表 prompt 真的生成了四维评分

### 尝试

在 `/admin` 的“已评分文章”里发现重要性、时效性、可读性正常，但所有文章的可信度都是 `0`。第一反应容易怀疑前端展示、接口映射或数据库读取有问题。

### 碰壁

继续检查后发现，Article Source Hub 的 Prisma schema、API 类型和后台 UI 都已经有 `scoreCredibility`，但 DeepSeek 评分 prompt 仍只要求输出重要性、时效性、可读性三个字段；解析逻辑还把缺失的 `credibilityScore` 静默兜底成 `0`。

只读数据库验证进一步确认：已成功评分文章的 `scoreCredibility` 全部为 `0`，另外三个分数有正常分布。这说明问题不在展示层，而在评分生成和入库阶段。

### 纠正

把评分规则统一改成四维：

- 重要性 30%
- 时效性 30%
- 可读性 15%
- 可信度 25%

同时要求 DeepSeek 输出 `credibilityScore`，缺失时直接按评分失败处理，不再静默写 `0`。后台总得分按四维权重计算，并在已评分文章中展示。

### 成功

评分 prompt、解析、总分公式和后台展示保持一致。后续新评分不会再把缺失可信度伪装成 `0`；旧文章可以通过重评补齐可信度。

### 经验

新增结构化字段时，必须同时检查四层是否一致：数据库字段、模型 prompt、解析校验、展示/排序逻辑。兼容兜底如果把“缺字段”变成合法业务值，很容易让后台看起来正常，实际长期积累错误数据。

## 案例 26：AI 编辑标题要单独存储，不能覆盖原始来源标题

### 尝试

为了让晨报子标题不直接照抄公众号标题，准备让 DeepSeek 在素材评分阶段生成更适合晨报展示的标题。

### 碰壁

如果直接覆盖 `Article.title`，晨报看起来会变好，但后台和运营会失去原始公众号/RSS 标题，后续按原标题查找来源文章会变困难。另一方面，如果只在晨报生成 prompt 里临时改写标题，标题不会入库，后台已评分文章和后续复用仍会看到原标题。

### 纠正

在 Article Source Hub 的 `Article` 上新增独立字段 `aiTitle`：

- `title` 永远保留原始标题。
- `aiTitle` 保存 DeepSeek 生成的事实型编辑标题。
- Article Hub API 的 `title` 优先返回 `aiTitle`，同时用 `originalTitle` 返回原始标题。
- 如果 DeepSeek 没有生成 `aiTitle`，允许用原标题兜底，避免评分和晨报链路中断。

### 成功

晨报和后台默认使用更适合展示的 AI 编辑标题，同时后台仍能看到原标题用于溯源。本机 Article Hub schema 已通过 `db:push` 同步 `aiTitle` 字段，类型检查通过。

### 经验

展示标题和来源标题是两个不同语义。涉及采集、去重、运营查找和用户展示的字段，不能为了前端效果直接覆盖原始来源数据；应新增派生字段，并在接口层明确哪个字段用于展示、哪个字段用于溯源。

## 案例 27：混合工作树里精确暂存比直接提交更容易出错

### 尝试

修复 `/history` 用户隔离和普通导航后，用户要求先提交一次 Git。当前工作树里已经存在多处未提交改动，其中部分文件和本轮修改重叠，于是尝试用手工构造补丁和 `git add -p` 只暂存本轮相关 hunk。

### 碰壁

第一次用 `git apply --cached` 暂存补丁时，因为补丁上下文和当前 index 不一致，出现 patch does not apply。随后用 `git add -p` 时，部分 hunk 选择序列和实际交互块不完全对应，差点把同文件里此前已有的发送流程改动混入提交。

第二次拆分发件地址提交时，又尝试用 `git update-index --cacheinfo` 从临时文件构造暂存版本，但临时文件写入方式把换行处理坏了，导致 staged diff 变成大规模删除，不适合提交。

### 纠正

先用 `git reset` 清空暂存区，再反复查看 `git diff --cached`，确认暂存内容是否只包含本轮目标。对于安全隔离提交，只暂存历史接口鉴权、历史页 token 请求和导航改动；对于发件地址提交，则接受同一配置边界里已有的环境变量清理一起提交，但在提交前明确核对 staged diff 和运行验证。

### 成功

最终拆成两个提交：

```text
641f38f fix: isolate user send history
880db81 feat: split email sender addresses
```

并在每次提交前通过：

```powershell
npm.cmd run typecheck
node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"
```

### 经验

工作树已有用户改动时，提交前必须以 `git diff --cached` 为准，而不是相信暂存命令已经按预期执行。手工补丁和交互暂存都可能因为上下文、换行或 hunk 拆分失败而误暂存；一旦暂存内容不干净，应立即 `git reset` 暂存区重来。必要时可以在最终说明里明确哪些未提交改动是既有遗留，避免把“提交成功”误解为“工作树已干净”。

## 案例 28：晨报总标题不能靠硬截断保证长度

### 尝试

用户要求把全文整理阶段生成的晨报标题统一为 `NewsYY每日晨报 | xxxxx`，并且不要再带日期。初次修复时，在总编辑 prompt 里增加了固定格式要求，同时在服务端增加标题规范化和兜底逻辑。

为了避免标题过长，服务端兜底标题使用了最大字数常量，并对来源条目标题执行 `slice(0, 24)`。

### 碰壁

用户重新发送邮件后，标题显示为：

```text
NewsYY每日晨报 | AI模型调用中间商OpenRouter融资1
```

这个标题看起来像被截断，实际问题也确实来自服务端兜底逻辑。`slice(0, 24)` 把完整金额或完整事件切成了半截，导致“融资1亿美元”一类表达只剩“融资1”。另外 prompt 里写“8 到 24 个中文字符”也会诱导模型主动压缩标题，和“标题应该总结当日新闻”目标冲突。

### 纠正

删除标题最大长度常量和所有标题兜底里的硬截断逻辑，只保留最小质量要求：

- `title` 仍必须使用 `NewsYY每日晨报 | xxxxx`。
- `xxxxx` 建议至少 16 个中文字符，但不设置最大字数。
- 如果标题包含公司名、产品名、金额、比分、排名或机构名，必须保留完整表达。
- 宁愿标题稍长，也不能截断成半句话、半个实体或半个数字。
- 开场摘要从 2 到 3 句改为 3 到 5 句。
- 邮件隐藏预览不再对 `openingSummary` 做 `slice(0, 110)`。
- 增加疑似截断检测：如果模型标题在“融资、估值、收入、增长”等语义后直接停在数字上，就丢弃模型标题并用完整条目标题兜底。

### 成功

`npm.cmd run typecheck` 通过。代码里不再有标题最大长度常量，也不再对晨报总标题或开场摘要做可见内容截断。后续标题会优先保持完整新闻表达，而不是为了短而破坏实体、金额和句意。

### 经验

标题质量不能靠机械截断解决。对用户可见的新闻标题，长度控制应该放在 prompt 的写作偏好里，并用“最小质量”和“完整表达”约束兜底；服务端只能做格式修正、坏标题识别和安全兜底，不能随意按字符切断。凡是涉及金额、比分、排名、公司名、产品名和机构名的字段，都应默认不可截断。

## 案例 29：React 列表 key 不能使用 AI 生成标题

### 尝试

在 `/admin` 查看晨报详情时，页面报错：

```text
Encountered two children with the same key
```

报错里的 key 是一段新闻标题。直观看起来像 DeepSeek 给两篇不同文章取了完全相同的 AI 编辑标题。

### 碰壁

DeepSeek 生成重复标题是允许发生的业务情况。即使加强 prompt，也不能保证标题全局唯一；同一主题下两篇相近新闻、同公司融资新闻或同场比赛报道，都可能被模型概括成相同标题。

真正的问题是前端把 `section.key + item.title` 当作 React list key。标题是展示文本，不是稳定唯一标识。标题一旦重复，React 就无法正确维护列表项身份，可能导致重复渲染、遗漏或状态错乱。

### 纠正

把晨报条目列表的 key 改为基于来源 URL 和位置生成：

```ts
`${sectionKey}-${item.sourceUrl}-${index}`
```

并同步修复三个渲染晨报条目的地方：

- 首页/发送台预览
- 历史记录详情
- 管理后台记录详情

### 成功

`npm run typecheck` 通过。即使 DeepSeek 为不同文章生成相同标题，只要来源 URL 或列表位置不同，React key 也不会再冲突。提交：

```text
6459cbe fix: use stable brief item keys
```

### 经验

React key 必须来自稳定身份字段，而不是可变展示文案。AI 生成内容尤其不能被当作唯一标识；标题、摘要、标签都可能重复或被重写。渲染新闻条目时，优先使用文章 ID、canonical URL、source URL 这类身份字段，最后才用 index 做兜底组合。

## 案例 30：账号管理里的邮箱、密码和订阅天数需要拆开建模

### 尝试

把首页登录后的“欢迎回来”板块继续扩展，准备在同一个卡片里放更新密码、改邮箱、改昵称和订阅状态。

### 风险

首页首屏会变成账号设置页，用户核心动作“发送晨报”被挤压；同时“连续订阅天数”如果直接用 `createdAt` 推算，会把暂停过又重新启用的用户误展示为长期连续订阅。

邮箱变更也不能只依赖当前登录态直接修改。绑定邮箱既是登录账号，也是晨报接收地址；如果当前会话被盗或用户误填，直接更新会造成账号接管风险。

### 纠正

账号能力拆到 `/account` 独立页面：

- 首页只保留账号摘要、订阅状态和连续订阅天数。
- 昵称使用 `displayName` 独立保存，只影响站内展示。
- 绑定邮箱必须先向新邮箱发送验证码，再用当前登录会话确认。
- 连续订阅使用 `subscriptionActivatedAt` 独立建模；暂停订阅和退订链接都会清空该字段，重新启用时从当前时间重新开始。
- 点击“暂停订阅”前增加站内确认弹窗，明确提示不会再收到定时晨报，且连续订阅天数会清零。

### 经验

账号资料、登录凭证、接收地址和订阅状态是不同语义，不应混在首页主流程里。涉及身份归属的邮箱变更必须验证新邮箱；涉及“连续”含义的展示必须有独立起点字段，不能用账号创建时间冒充连续订阅时间。

## 案例 31：新增 Prisma 字段后端报错时先确认迁移是否已应用

### 尝试

账号管理功能新增了 `User.displayName` 和 `User.subscriptionActivatedAt`，代码和 Prisma Client 生成都已经完成，于是启动 `npm run dev:all` 做本地验证。

### 碰壁

后端启动后访问用户相关接口报错。单独导入 `backend/server.ts` 和访问 `/api/health` 都正常，说明不是 TypeScript 导入或基础服务启动失败；真正的风险点在于 `/api/me`、订阅用户扫描等路径会读取新字段。

### 纠正

先检查端口和进程，确认 3001 后端进程可启动；再执行：

```powershell
npm.cmd run db:migrate
```

迁移 `20260527000200_add_account_management_fields` 应用后，本地数据库补齐了 `displayName` 和 `subscriptionActivatedAt` 两列。

### 成功

迁移后验证通过：

```powershell
npm.cmd run typecheck
node --experimental-transform-types -e "import('./backend/server.ts').then(() => console.log('backend import ok'))"
```

同时 `/api/health` 正常，读取 active 用户时可以返回 `displayName` 和 `subscriptionActivatedAt`。

### 经验

新增 Prisma 字段后，`db:generate` 只保证代码侧类型可用，不代表数据库已经有对应列。遇到“服务能启动但用户接口报错”时，应优先区分三层：服务进程是否启动、Prisma Client 是否已生成、目标数据库是否已应用迁移。只要运行路径读取了新字段，本地或生产库就必须先完成迁移。

## 案例 32：生成图直接插入卡片会显得生硬

### 尝试

为了替换首页偏好卡片里偏生硬的解释文案，使用 `gpt-image-2-skill` 生成了一张暖纸张风格的晨报偏好插图，并直接放进卡片内容区。

### 碰壁

图片本身风格合适，但直接作为矩形图片块插入后，边界、阴影和图像对比都过于明确，看起来像外部素材硬贴在页面里，而不是产品界面的一部分。

### 纠正

不重新生成图片，而是在 CSS 层把它处理成卡片内的氛围层：

- 去掉硬边框和厚重图片阴影。
- 用 `aspect-ratio` 固定视觉高度，避免加载抖动。
- 用 `filter` 降低饱和度和对比度，提高亮度。
- 用 `opacity` 降低视觉重量。
- 用 `mask-image: radial-gradient(...)` 做四周渐隐。
- 用伪元素叠加米色水平和垂直渐变，让图片边缘融进卡片背景。

### 成功

图片从“硬插入的内容块”变成了偏好卡片里的柔和视觉层，不再和表单信息抢注意力。`npm.cmd run typecheck` 通过，图片资产提交为：

```text
public/assets/brief-preferences.png
```

### 经验

生成图用于工具型界面时，不能只看图片本身是否好看，还要看它和面板、背景、信息层级的关系。装饰性图片应尽量无文字、无 logo、低对比、低饱和，并通过渐变、遮罩、透明度和裁切融入页面；准确业务规则仍然应该用真实 UI 文本和数据表达。

## 案例 33：临时 Playwright 包能跑 CLI，不一定能被 Node require

### 尝试

改造 `/history` 后，为了不依赖真实登录态和数据库记录，准备用 Playwright 在浏览器里拦截 `/api/send-records*`，注入假发送记录，验证桌面端和移动端的折叠、分页和晨报展开状态。

### 碰壁

项目本身没有安装 `playwright` 依赖。先把项目 `node_modules` 加到 Node REPL 仍然无法 `import("playwright")`；再尝试：

```powershell
npm.cmd exec --yes --package=playwright -- node -e "const { chromium } = require('playwright')"
```

命令里的临时包没有暴露给当前 `node -e` 的 CommonJS `require()`，仍然报 `Cannot find module 'playwright'`。同时，`npm.cmd exec --yes --package=playwright -- playwright --version` 可以成功输出版本，说明 CLI 可用，但不等于 Node 脚本可直接 require 这个临时包。

### 纠正

没有把 Playwright 加入项目依赖，也没有写临时测试文件污染仓库。验证改为三层：

- `npm.cmd run typecheck` 验证类型。
- `Invoke-WebRequest http://localhost:3000/history` 触发 Next 编译并确认返回 200。
- 静态检查用户端组件里不再直接渲染 `Backend`、英文状态或列表中的 `runId`；`runId` 只保留为 React key 和折叠技术信息。

### 成功

`/history` 在 dev server 中成功编译并返回 200，`git diff --check` 通过，类型检查通过。发送记录页面完成用户化改造：普通视图只显示发送状态、日期、邮箱和晨报摘要，技术信息折叠，移动端历史列表按 6 条分页展开。

### 经验

临时 CLI 包和 Node 可导入依赖是两回事。需要浏览器级拦截验证时，最好使用项目已有的 Playwright 依赖或专门的测试脚本；如果当前任务只是 UI 展示改造，且不适合引入依赖，应明确降级到编译、HTTP 和静态断言验证，并在最终说明里写清楚浏览器拦截验证未执行。

## 案例 34：NodeSource 安装命令不能把 `apt install` 接在 `bash -` 后面

### 尝试

在 Ubuntu 服务器上安装 Node.js 22 时，尝试执行：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - apt install -y nodejs
```

### 碰壁

终端报错：

```text
/usr/bin/apt: /usr/bin/apt: cannot execute binary file
```

这个命令把 `apt install -y nodejs` 当成了传给 `bash -` 的参数，而不是在 NodeSource 初始化完成后执行的第二条命令。

### 纠正

改成明确的两段式一行命令：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
```

### 成功

Node.js 22 和 npm 安装成功，后续可以继续安装 PM2、构建项目并启动生产服务。

### 经验

管道命令后面接安装步骤时，要用 `&&` 明确表达“初始化脚本成功后再安装”。不要把后续命令写进 `bash -` 的参数位。

## 案例 35：npm 全局升级权限错误不等于必须修 npm

### 尝试

服务器上当前 npm 是 `10.9.7`，于是尝试升级：

```bash
npm install -g npm@11.12.1
```

### 碰壁

普通用户没有权限改 `/usr/lib/node_modules/npm`，报 `EACCES`：

```text
permission denied, rename '/usr/lib/node_modules/npm'
```

### 纠正

没有继续强行升级 npm。确认 npm 10.x 足够部署当前项目后，只对真正需要全局安装的 PM2 使用 sudo：

```bash
sudo npm install -g pm2
```

项目依赖安装仍使用普通用户在项目目录内执行：

```bash
npm ci
```

### 成功

部署继续推进，避免了不必要的 npm 自身升级风险。

### 经验

全局 npm 包目录通常归 root 管理，普通用户升级全局 npm 会触发权限问题。部署时应先判断版本是否真的不满足项目要求；能用 Node 自带 npm 完成部署时，不要把升级 npm 变成新的风险点。

## 案例 36：`.env` 里的空格会让 API key 匹配检查产生假象

### 尝试

Article Source Hub 同步来源配置时返回：

```json
{"ok":false,"error":"UNAUTHORIZED"}
```

检查主项目和子项目 key 时，看到二者的 `xxx` 部分完全一致，于是认为鉴权不该失败。

### 碰壁

`.env` 中实际写法是：

```env
ARTICLE_SOURCE_HUB_API_KEY = xxx
ARTICLE_HUB_API_KEY = xxx
```

用 `grep '^ARTICLE_SOURCE_HUB_API_KEY='` 检查时匹配不到带空格的行，两个 shell 变量都可能变成空字符串，从而出现“match”的假象。与此同时，Article Hub 进程读取到的鉴权 key 和 curl header 里的 key 并不一致，继续返回 `UNAUTHORIZED`。

### 纠正

把变量统一改成无空格格式：

```env
ARTICLE_SOURCE_HUB_API_KEY=xxx
ARTICLE_HUB_API_KEY=xxx
```

并重启 Article Hub：

```bash
pm2 restart article-source-hub --update-env
```

随后用同一行命令提取 key 并同步配置：

```bash
cd /www/NewsYY && KEY="$(grep -m1 '^ARTICLE_SOURCE_HUB_API_KEY=' .env | cut -d= -f2- | tr -d '\r')" && curl -s -X POST -H "Content-Type: application/json" -H "X-Article-Hub-Key: $KEY" --data-binary @config/source-config.json http://127.0.0.1:3200/api/source-config
```

### 成功

来源配置同步成功：

```json
{"ok":true,"wechatSourcesUpserted":42,"websiteSourcesUpserted":4}
```

### 经验

生产 `.env` 统一使用 `KEY=value`，不要写 `KEY = value`。排查密钥一致性时，不能只看肉眼上的值相同，还要确认脚本提取、Node `--env-file` 读取和运行中 PM2 进程加载的是同一个值。

## 案例 37：采集返回 `runs: []` 不是接口失败，而是来源表为空

### 尝试

部署后手动执行：

```bash
npm run collect:sources
```

返回：

```json
{
  "ok": true,
  "runs": [],
  "assessment": {
    "checkedCount": 0,
    "assessedCount": 0
  }
}
```

### 碰壁

这看起来像采集失败，但接口本身返回 `ok: true`。真正原因是 Article Source Hub 从自己的 `article_source_hub.Source` 表读取 enabled source，而首次部署时这张表还没有同步 `config/source-config.json`。

### 纠正

先把主项目来源配置同步到 Article Hub：

```bash
cd /www/NewsYY && KEY="$(grep -m1 '^ARTICLE_SOURCE_HUB_API_KEY=' .env | cut -d= -f2- | tr -d '\r')" && curl -s -X POST -H "Content-Type: application/json" -H "X-Article-Hub-Key: $KEY" --data-binary @config/source-config.json http://127.0.0.1:3200/api/source-config
```

再执行采集。

### 成功

Article Hub 返回 `wechatSourcesUpserted` 和 `websiteSourcesUpserted`，说明来源已经进入数据库，后续采集不再是空 source run。

### 经验

`collect:sources` 是调用 Article Hub 运行采集，不负责自动把本地 JSON 配置灌入 Article Hub 数据库。首次部署、重建数据库或清空 Article Hub schema 后，都要先同步来源配置。

## 案例 38：公网 `/api-backend` 是 Nginx 路由前缀，不是后端接口改名

### 尝试

部署后公网后台接口显示为：

```text
http://81.71.xx.xx/api-backend/api/admin/overview
```

而本地测试时一直使用：

```text
http://127.0.0.1:3001/api/...
```

### 碰壁

容易误以为后端 API 路径从 `/api` 改成了 `/api-backend/api`，或者担心 `.env` 中不应该配置 `/api-backend`。

### 纠正

明确生产拓扑：

```text
公网浏览器 -> Nginx /api-backend/ -> 127.0.0.1:3001 /api/...
```

因此：

- 浏览器和前端构建变量使用 `https://域名或公网 IP/api-backend`。
- 服务器内部排查主后端使用 `http://127.0.0.1:3001/api/...`。
- 后端代码里的接口仍然是 `/api/...`，没有变成 `/api-backend/api/...`。

### 成功

公网注册登录成功，说明 Nginx `/api-backend` 转发和主后端链路正常。

### 经验

前端公网 base URL 和后端服务监听路径是两层概念。Nginx path prefix 只负责外部路由转发，不应反向污染后端代码和内部排查命令。

## 案例 39：PM2 重复进程要优先重建唯一进程组

### 尝试

部署过程中多次启动服务后，`pm2 status` 中出现两个 `newsyy-frontend` 和两个 `newsyy-backend`。

### 风险

同名重复进程会造成端口占用、反复重启、日志混杂和排查困难。只按 id 删除其中一个虽然可行，但需要判断哪个进程是真正监听端口的进程，容易删错。

### 纠正

采用短暂停机但边界清晰的方式：删除所有相关同名 PM2 进程，然后按标准顺序重建唯一一组：

```bash
pm2 delete newsyy-frontend newsyy-backend article-source-hub
cd /www/NewsYY && pm2 start "npm run start" --name newsyy-frontend && pm2 start "npm run start:backend" --name newsyy-backend && cd /www/NewsYY/article-source-hub && pm2 start "npm run start" --name article-source-hub
pm2 save
```

### 成功

PM2 服务组恢复为前端、主后端和 Article Hub 各一个进程，状态更容易检查，开机自启配置也更干净。

### 经验

生产排障不一定要追求零秒中断。对于刚部署阶段的重复 PM2 进程，短暂停机重建唯一进程组比在混乱状态下逐个删 id 更可靠。

## 案例 40：多模型接入不要只改 `.env`

### 尝试

为了让小米 MiMo 分担 DeepSeek 在评分、主题整合和最终整合里的任务，最初方案是新增 `.env` / `.env.example` 配置，通过环境变量控制是否启用 DeepSeek、是否启用 MiMo，以及各环节使用哪些模型。

### 碰壁

用户进一步要求可以直接在 `http://xxx/admin` 里配置模型使用。如果只靠 `.env`，每次切换都要改服务器文件并重启服务，不符合运营后台的使用方式；如果把 API Key 放进后台表单，又会让密钥进入浏览器，扩大安全边界。

### 纠正

把配置拆成两层：

- `.env` 只保存 API Key 和 OpenAI-compatible Chat Completions endpoint。
- `/admin` 只保存供应商启用状态、评分单评/双评、评分模型、主题整合模型和最终整合模型。

主项目使用 `config/model-config.json`，Article Source Hub 使用 `article-source-hub/config/model-config.json`。后台保存主项目配置后，会尽量同步到 Article Source Hub；Hub 不可达时主项目配置仍保存成功，并提示同步失败。

### 成功

模型池固定为 `deepseek-v4-flash`、`deepseek-v4-pro`、`mimo-v2.5`、`mimo-v2.5-pro`。主题整合和最终整合使用单模型；文章评分支持单评和双评。类型检查通过：

```powershell
npm.cmd run typecheck
cd article-source-hub
npm.cmd run typecheck
```

### 经验

密钥和运行策略不是同一层配置。密钥适合留在服务器环境变量里，模型路由策略适合放到管理员后台；这样既能让运营切换模型，又不会把密钥暴露给浏览器。

## 案例 41：MiMo 评分比 DeepSeek 更容易触发速率限制

### 尝试

接入 MiMo 后，文章评分按原有 Article Source Hub 并发策略运行。DeepSeek 过去在这个并发下没有明显问题，于是初始实现沿用了默认并发。

### 碰壁

实际运行中，MiMo 返回大量：

```text
Too many requests
```

部分文章被写成 `assessmentStatus=failed`。更重要的是，原来的待评分查询不会再次捞起 `failed` 文章，这意味着限速造成的失败需要手动干预。

### 纠正

评分任务改为：

- MiMo 参与评分时，未显式配置 `ARTICLE_ASSESSMENT_CONCURRENCY` 的情况下默认并发降为 1。
- 遇到 `Too many requests`、`rate limit` 或 `429` 时，按 `ARTICLE_ASSESSMENT_RATE_LIMIT_RETRY_DELAY_MS` 做退避重试。
- 限速失败的文章写入 `assessedAt`，并在 `ARTICLE_ASSESSMENT_FAILED_RETRY_DELAY_MS` 后重新进入评分候选。
- `assess` 脚本在断开 Prisma 后显式退出，避免终端在 `finished` 后迟迟不回到提示符。

### 成功

MiMo 限速不会再让文章永久停留在 failed 状态。默认策略更保守，仍允许通过环境变量按实际套餐限额调整并发和退避窗口。

### 经验

不同模型供应商的限速模型不能按一个默认并发假设处理。引入新供应商时，评分任务要把“限速失败”和“内容结构失败”区分开；前者应该自动延后重试，后者才需要人工排查 prompt 或正文质量。

## 案例 42：双评只落库一次，终端日志不能按模型次数理解

### 尝试

双评实现后，终端仍然每篇文章只显示一次：

```text
[article-assessment] assessing ...
[article-assessment] assessed ...
```

直观看起来像每篇文章只评了一次。

### 碰壁

这里容易把“文章级日志”误解成“模型级日志”。实际代码是在同一篇文章内部同时请求两个模型，合并两个结果后只更新一次 `Article` 记录；终端默认日志只记录文章级开始和文章级写入成功。

### 纠正

明确双评写入语义：

- 两个模型都成功时，四维分数取平均，标签合并去重。
- `aiTitle`、`aiSummary`、`primaryThemeKey` 使用第一个成功模型的结果。
- `qualityScore` 根据平均后的四维分重新计算。
- `assessmentModel` 写成 `dual:<modelA>+<modelB>:four-dimension-title-v1`。
- 只有一个模型成功时，使用成功模型完整结果，`assessmentModel` 写成 `fallback:<model>:four-dimension-title-v1`。

### 成功

判断双评是否成功不再依赖终端日志条数，而是查看数据库中的 `assessmentModel`。`dual:` 代表双评成功，`fallback:` 代表只有一个模型成功。

### 经验

批处理日志要区分“任务级、文章级、供应商级”。如果业务结果只落库一次，就不应该用日志出现次数推断内部调用次数；关键判据应写入持久化字段，便于后台和数据库排查。
