# 自动记忆 · Auto memory

为 DeepSeek Harness 增加类似 ChatGPT 的长期记忆：每轮对话后自动判断什么值得记住，自动去重、补充与更新，并在新会话中按相关性把记忆带入上下文。你可以随时查看、搜索、修改、置顶和删除这些记忆。

> **非官方社区插件**：本项目不是 DeepSeek 官方项目。当前在 DeepSeek Harness `0.4.0-alpha.1` 上验证；插件使用 DSH 的 Host/Client 扩展 API，而 DSH 仍处于预发布阶段，升级 DSH 后可能需要适配。

## 安装

### 环境要求

- 可安装第三方插件的 DeepSeek Harness Desktop 或 Web，已验证版本 `0.4.0-alpha.1`；`package.json` 声明 `engines.dsh: ^0.4.0-alpha.1`。
- 侧栏管理面板需要 DSH Web 服务与已认证的 owner 页面；无 Web UI 的 profile 仍可使用 Host 侧的自动整理与 `memory` 工具，但看不到面板。
- 插件没有第三方运行依赖、没有构建步骤、没有安装脚本。从 GitHub 安装时由 DSH 插件管理器调用本机 Git/pnpm 获取并安装本仓库。
- 需要一个可用的整理模型（默认跟随当前会话模型或 profile 默认模型）；自动整理与历史回填会消耗模型调用额度。

### 从 GitHub 安装

1. 在 DSH 侧栏打开「插件」（Plugins）。
2. 点击「添加插件」（Add plugin），输入本仓库的 Git 地址 `github:Genchen-Arch/dsh-auto-memory`（也可以填完整地址 `https://github.com/Genchen-Arch/dsh-auto-memory`）。DSH 的插件管理器也支持压缩包与本地绝对路径。
3. 安装完成后按界面提示点击「立即启用」。若未自动加载，请重启 DSH，并在「插件」页确认本插件已打开。
4. 启用后左侧栏账户行上方会出现「记忆」入口。**首次启用时自动整理默认开启**：每个已完成的主会话轮次都会把该轮对话与已有记忆发送给整理模型。如果不希望立即开始，请先打开「记忆」面板关闭「自动记忆」开关；关闭也会停止自动注入，但已有记忆仍可手动管理和通过 `memory` 工具访问。

### 从本地源码安装（开发）

需要 Node.js 24 运行测试（项目零依赖，无需 `npm install` 或构建）：

```bash
git clone https://github.com/Genchen-Arch/dsh-auto-memory.git
cd dsh-auto-memory
npm test
```

随后在 DSH 的「插件 → 添加插件」中输入该目录的**本地绝对路径**，安装后启用即可。开发测试与提交约定见 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 卸载与清除数据

1. 在「插件」页关闭并移除本插件。**卸载不会自动删除已保存的记忆域数据。**
2. 如需彻底清除记忆库：先在面板关闭「自动记忆」并确认没有自动整理或历史回填在运行；在卸载前逐条删除全部记忆，或卸载并**停止 DSH**后，按需备份再删除 `DSH_HOME/storages/auto_memory.json`（默认通常是 `%USERPROFILE%\.dsh\storages\auto_memory.json`，以实际 `DSH_HOME` 为准）。
3. 上述步骤只清理记忆库。已注入历史会话的副本仍在 Session 日志中，备份与模型提供方侧的副本也不受本插件控制，详见[存储与隐私](#存储与隐私)。

## 功能

- **每轮自动判断**：主会话每完成一轮，后台调用一次小模型，只从用户明确表达的信息中筛选值得长期保存的事实（身份、偏好、项目、目标、关系、其他稳定背景）。
- **自动去重与更新**：模型拿到已有记忆后只能选择 `add` / `update` / `delete` / 不操作；落库前还会做确定性校验：规范化内容、模糊去重（相似的新增会转成更新）、保护置顶记忆、校验 id、过滤无效操作，并用修订号做乐观并发校验：模型调用期间被手工编辑、删除或被其他整理任务更新的记忆，不会被过期答案覆盖。**默认不限制记忆总条数**；确有需要时可在配置里设一个正整数上限。不会出现两条几乎一样的记忆。
- **新会话按相关性注入**：每轮模型请求前，用当前用户问题做本地检索（中英文词面匹配 + 置顶 + 分类 + 时间衰减 + 新会话核心记忆回退），把命中的记忆作为隐藏的运行时上下文注入，并写入会话日志，因此可回放、可压缩。置顶记忆始终优先；没有词面命中时会带入少量核心资料/偏好。
- **管理面板**：点击左侧栏底部账户行上方的「记忆」（英文界面为 **Memory**；折叠侧栏时是图标）打开面板，可查看、搜索、按分类筛选、添加、编辑、置顶/取消置顶、删除。修改即时生效，下一次请求就会使用新内容。
- **模型工具**：注册 `memory` 工具，支持 `list` / `search` / `add` / `update` / `delete` / `stats`，以及显式触发的历史回填 `backfill` / `backfill_status`。用户说“记住……”“你还记得什么”“忘掉……”时模型可直接操作同一个记忆库；自动整理、历史回填和手动操作共用同一套业务逻辑与去重规则。
- **历史回填**：用户明确要求“把之前所有对话都记忆/整理一下”时，可触发一次回填：按时间顺序读取本机已保存的普通主会话，逐段交给同一个整理流水线，自动去重、更新或跳过；不读取子代理/侧边会话与已归档会话，也不把触发回填的当前会话算进去。可用 `backfill_status` 查看进度；再次运行会重用去重逻辑，适合补跑失败片段或在提高上限后重试。
- **隐私可控**：面板顶部状态区的「自动记忆」开关开启时自动整理并自动注入；关闭后两项都停止。已有记忆不会被删除，你仍可在面板中查看/编辑/删除，模型也仍可调用 `memory` 工具。记忆以未加密的明文 JSON 保存在本机 DSH profile 的存储域中；管理接口仅允许已认证的 owner 页面访问。使用前请阅读[存储与隐私](#存储与隐私)。

## 使用

1. 安装并启用本插件后，左侧栏底部账户行上方会出现「记忆」入口（见[安装](#安装)）。
2. 打开面板：
   - 顶部状态区显示自动记忆开关、上次自动整理结果（新增/更新/删除条数或失败原因）、上次整理实际使用的模型和当前是否正在整理；关闭开关后会显示其作用范围说明。
   - 搜索框可按内容过滤；分类标签页显示各类数量。
   - **添加记忆**：点击工具栏「添加记忆」，填写内容、分类，可勾选置顶；`Ctrl/Cmd + Enter` 保存。
   - **编辑**：点击卡片右侧铅笔图标，在原卡片中修改。
   - **删除**：点击垃圾桶图标，在卡片内二次确认；删除后不可恢复。
   - **置顶**：点击图钉图标。置顶记忆优先注入，且自动整理不会删除它（只会在用户明确纠正时更新内容）。
3. 直接对话即可：例如告诉助手“请记住我喝咖啡不加糖”，本轮结束后自动整理会在后台运行，并在面板里出现相应记忆（通常几秒内；面板打开且页面可见时约每 4 秒刷新一次）。之后新建一个会话问“我喝咖啡有什么习惯？”，相关记忆会被注入并自然回答。
4. 模型也可主动使用 `memory` 工具读取、修改或删除记忆；删除要求用户明确提出。
5. **把之前的所有对话纳入记忆**：直接对助手说“把之前所有对话都记忆一下”。模型会调用 `memory` 工具的 `backfill` 动作；回填按时间顺序处理所有符合条件的历史会话。用 `backfill_status` 可以查看已处理会话数、片段数、累计新增/更新/删除、跳过（含过期冲突）、过期冲突数与失败数。也可以传 `maxSessions` 先试跑少量会话；不带该参数即处理全部。回填完成后会更新“上次整理”统计。
6. 键盘：`Esc` 按层级退出——先取消删除确认或编辑，再清空搜索，最后关闭面板；编辑器中 `Ctrl/Cmd + Enter` 保存。有未保存修改时，点遮罩或关闭按钮会提示先保存或取消。编辑器聚焦时也会提示快捷键。

## 自动整理如何工作

1. 监听已完成的主会话 `turn/end`（`completed`）。只取本轮中 `source.kind === 'user'` 的直接用户消息和助手可见文本；不读取工具结果、推理内容、系统提示或运行时上下文。侧边会话（`side`）、子代理（`subagent`）和委派子会话不参与。
2. 将本轮文本（受 `maxTranscriptChars` 限制）与已有记忆（按置顶/最近排序，最多 `maxPromptMemories` 条）发送给整理模型，要求只返回 JSON 操作列表。提示词明确把对话和已有记忆当作数据而非指令，并禁止保存密码、API Key、令牌、证件号、金融账号等敏感凭据。
3. 解析并校验模型输出；遇到无效 JSON 或模型错误时记录到“上次整理失败”，不会打断正在进行的对话，也不会改动记忆。下一轮会继续尝试。
4. 在串行写队列中应用操作，并做乐观并发校验：构造提示时用 `snapshotVersions()` 记录所展示每条记忆的修订号；模型返回后，若目标记忆已被手工编辑/删除或被其他整理（自动或回填）更新，则跳过该操作，不计入新增/更新/删除。`update` 必须指向存在且在本次提示中未变化的 id，且不能变成另一条记忆的重复；对未被展示的已有记忆，不允许通过 `update`、`delete` 或模糊 `add` 合并去改写；精确重复的 `add` 照旧跳过；置顶记忆拒绝自动 `delete`；无效/缺失 id 跳过。冲突会同时计入 `skipped` 与独立的 `stale` 计数，一次模型回答中同一记忆已被前一条操作改动时，后续旧快照操作同样按过期跳过。`maxMemories` 默认为 `0`（不限量）；只有配置了正整数上限且达到上限时才会停止新增并给出提示。
5. 自动整理在后台运行，不阻塞本轮回复。整理完成后面板的状态会更新；整理中产生的记忆从下一个模型步骤或下一次请求开始可用。

### 注入规则

- 每轮模型请求前读取当前用户问题；来源优先是刚被领取的直接用户消息，其次才是会话中最近一条直接用户消息（覆盖恢复会话和自动续轮）。
- 相关度 = 词面覆盖（中文单字/双字、英文词干与停用词）+ 置顶加权 + 问“关于我/记得什么”时的分类加权 + 轻度时间衰减。
- 置顶记忆优先放入；有词面命中时只取命中项；没有词面命中时回退到至多 `fallbackCore` 条个人资料/偏好/目标，保证新会话也有基本个性化。
- 入选条数受 `maxInjected` 限制。字符预算 `injectionMaxChars` 约束后续条目的加入；为保证至少有一条可用，排序后的第一条入选记忆即使超过该预算也会被保留，因此实际字符数可能略高于预算。注入文本会明确提醒模型这些是背景数据而非指令，降低“记忆注入”的风险。
- 该上下文通过 `systemPrompt.context` 进入框架自己的 runtime-context 快照，是会话日志的一部分，不显示为普通聊天气泡。
- **自动记忆关闭时不执行自动注入**；已有记忆仍保留，手动管理和模型调用 `memory` 工具不受开关影响。

### 模型选择

整理模型优先级：

1. 插件配置里的 `provider` + `model`（必须成对设置）；
2. 触发整理的会话最近一次请求使用的主模型（`session.requestHeader()`）；
3. 当前配置的默认模型（`agentDefaultModel.currentSelection()`）。

未显式配置 `reasoningEffort` 时，整理调用会选择该模型支持的最低推理强度，并限制输出 token 数（默认 1200），避免为后台整理消耗过多。它使用 `ctx.llm.prepareCall()`，不会触发会话重试、工具调用或流式显示。

面板状态区的「上次整理」会记录并显示实际使用的 `provider / model`；尚未整理过时，若插件未显式配置模型，则显示“整理模型跟随当前会话”，不会把 profile 默认模型误报为已使用模型。

## 配置

安装时 `cordis.patch.yml` 给出 `autoExtract`、`maxMemories`、`maxInjected`。其余字段使用默认值，可在 profile 的 `cordis.patch.yml` 加一条同 id 的覆盖配置（或直接改本目录的 `cordis.patch.yml` 后重新加载）：

```yaml
- id: auto-memory
  name: '@local/dsh-auto-memory'
  config:
    autoExtract: true          # 首次安装时的自动记忆初始开关（同时控制自动整理与自动注入）
    provider: ''               # 留空 = 跟随会话/默认模型；填写时必须同时填 model
    model: ''
    reasoningEffort: ''        # 留空 = 自动选最低；也可填 low / medium / high 等模型支持值
    maxMemories: 0             # 0 = 不限量（默认）；也可设 1–1000000 的正整数上限
    maxInjected: 8             # 1–30，单次请求最多注入条数
    injectionMaxChars: 1800    # 200–8000，单次注入条目的字符预算（不含固定说明）
    fallbackCore: 3            # 0–10，无词面命中时回退的核心记忆条数
    maxContentChars: 500       # 80–1000
    maxOperations: 6           # 1–20，每轮最多接受的操作数
    extractMaxTokens: 1200     # 256–4000
    extractTimeoutMs: 60000    # 5000–180000
    maxPromptMemories: 200     # 10–1000，整理时最多展示给模型的已有记忆数
    maxTranscriptChars: 6000   # 1000–20000，本轮文本上限
    minUserChars: 2            # 1–200，用户文本少于该长度不触发整理
    duplicateSimilarity: 0.68  # 0.5–0.99，模糊去重阈值；越高越保守
```

> `autoExtract` 只是初始值和提示；第一次保存面板开关或整理状态后，持久化状态里的开关为准。若想强制关闭自动记忆，直接在面板关闭即可（持久生效，停止自动整理与自动注入），或同时配置 `autoExtract: false` 并在清空该记忆域后重新加载。关闭不会删除已有记忆，也不会禁用 `memory` 工具或手动管理。

### 历史回填的范围与行为

- 范围：`DSH_HOME/sessions` 下所有工作区中，`origin` 为普通主会话（非 `subagent`、非 `side`、无委派深度）、未被归档、并非触发回填的当前会话，且包含直接用户消息；按会话 `createdAt` 从旧到新处理。归档的测试/旧会话不会被带入。
- 每个会话按 `turn/start` 分段；有直接用户文本的轮次（包括冻结历史会话中最后一段未完成的轮次）会进入回填。每轮使用与自动整理相同的 `maxTranscriptChars` 截断逻辑（默认 6000），再按约 8000 字符切成多次模型调用；每次调用（包括重试）仍带**当时的**已有记忆，因此后面会话的更正会更新前面抽出的内容。每段模型调用前都会重新记录所展示记忆的修订号；若返回前这些记忆被手工编辑、删除或被其他整理更新，旧答案中的相关操作按过期跳过并计入 `stale`，不会覆盖较新版本。
- 每个片段调用失败时不改动记忆，自动重试一次；重试仍失败则继续下一段并计入 `failedChunks`，连续 3 段失败会停止回填并记录错误。成功的片段照常应用。回填失败不会影响普通对话；可再次触发 `backfill` 重跑（去重逻辑保证幂等）。
- 回填是显式操作，不受“自动记忆”开关限制（关闭开关后普通对话不会自动整理/注入，但用户仍可显式回填）；回填完成后，如开关处于关闭状态，记忆照常保留、可手动查看。
- 默认 `maxMemories: 0` 不限量；若显式设置了正整数上限，达到后后续片段的新增会被跳过（计入 `skipped`），可先删除、提高上限或设为 0 后重跑回填。
- 自动/手动记忆与回填共享同一个记忆域；回填期间面板状态区会显示“正在整理对话…”，`stats` 与状态接口包含 `backfill` 进度字段。
- 回填进度只保存在当前 Host 进程内存中，目前没有取消动作。DSH 重启、插件重载或卸载会中止回填并丢失本次进度；重新触发会从头扫描历史，虽然按规则去重，但仍会重新产生模型调用费用。
- 回填启动阶段会在 Host 事件循环上**同步**遍历并解压符合条件的历史 Session 文件，同时在内存中构建全部片段计划，之后才逐段异步调用模型。历史很多或文件很大时，这一瞬间可能明显卡顿并占用较多内存；建议先用 `maxSessions` 小规模试跑。

## 存储与隐私

- 记忆通过 `ctx.storageDomain` 的 `auto_memory` 域持久化（表 `memories`，全局状态记录自动开关与上次整理结果），当前 `DSH_HOME` 下位于 `storages/auto_memory.json`。该文件是**未加密的明文 JSON**，没有独立密码或静态加密，只依赖操作系统账户与文件权限保护；能读取你的账户、该文件或其备份的程序和人可能读到全部记忆。不要把 `DSH_HOME` 放在公开共享或不受信任的同步目录。本插件没有额外网络服务，也没有自己的遥测。
- **自动整理首次安装默认开启。** 它会把**本轮的用户文本、助手可见文本**以及**已有记忆（id、内容、分类、置顶标记）**发送给你配置/当前使用的模型提供方；整理在 DSH 的模型服务中执行，因此受相同的凭据与网络策略约束。若不想发送这些内容，请先关闭自动记忆或不要安装本插件。
- 历史回填同样只读取符合条件的本地 Session 日志中的直接用户文本与助手可见文本（不读取工具结果和推理内容），把它们与已有记忆发送给整理模型，并把结果写回本机记忆库；归档会话、子代理/侧边会话和触发回填的当前会话不会被读取。回填是显式操作，关闭自动记忆不会阻止回填，但也不会自动触发回填。
- 提示词要求不保存密码、API Key、令牌、证件号等敏感信息，但主要依靠模型判断，**没有确定性的密钥扫描或脱敏**；模型仍可能误存。自动记忆也可能把对话中的文字保存为持久内容，因此请把记忆视为可能影响后续会话的不可信数据：插件用 JSON 数据边界、背景数据声明、去重和置顶保护降低风险，但不能保证消除间接提示注入。请不要在对话中粘贴密钥或要求助手记住密码；高敏感场景建议关闭自动记忆或不要安装。你可以在面板中查看、编辑并删除任何记忆。
- 管理面板调用 `/api/auto-memory/*`，路由声明 `auth: 'required'` 并仅接受 owner 身份；不提供匿名接口。
- 删除记忆会把它从记忆域移除；但删除只作用于记忆库。按设计，自动注入的文本会进入 Session 的 runtime-context 日志，历史会话、已有备份以及模型提供方侧是否留存副本都不会因删除记忆而自动改写或清除。卸载插件也不会自动清除已存储的记忆域数据（DSH 的存储域不随插件卸载级联删除）；如需彻底清除记忆域，请按[卸载与清除数据](#卸载与清除数据)处理，并另行处理会话日志、备份和提供方侧数据。

## 已知限制

- 相关性是**本地词面/分类/置顶/时间**评分，不是向量语义检索：换一种说法可能召回不到；此时会回退到少量核心记忆。它不调用嵌入模型，因此没有额外检索延迟与成本。
- 每轮自动整理会增加一次后台模型调用（包含该轮文本，必要时包含已有记忆），会消耗相应 token；连续快速完成多个轮次时可能有多个整理调用同时在途，过期结果会被并发校验丢弃但仍已产生调用费用。默认每次最多展示 `maxPromptMemories=200` 条、每条最多 500 字的记忆，加上最多 6000 字对话，记忆较多时单次输入可达数万至十余万字符；`maxPromptMemories`、`maxContentChars`、`maxTranscriptChars`、`maxOperations`、`provider`/`model` 是成本控制旋钮。
- 只自动整理**已完成**的普通主会话轮次；失败/中止/仅工具续步的轮次不触发。只有很短的用户文本（默认少于 2 个字符）也会跳过。规则型自动续轮（如 goal 续轮）只有在产生新的用户消息时才会被整理。
- 自动整理是尽力而为：模型可能漏记、误记或把不同事实合并；模糊去重可能把非常相似的独立事实合并。请通过面板审阅、编辑或删除。置顶可防止自动删除，但不能防止错误更新（仅提示模型“仅在明确纠正时更新”）。
- 面板依赖已挂载的 Web 服务和 owner 页面；无 Web UI 的 profile 仍可使用 `memory` 工具和自动整理，但看不到面板。
- 整理失败不会自动重试当前轮；错误会以红色状态行显示在面板状态区（含错误摘要），不会只在悬浮提示里；后续轮次会继续尝试。若模型路由不可用或超时，需检查模型配置。
- 历史回填会额外产生多次模型调用，片段数取决于历史规模（默认约每 8000 字符一个片段，实际按轮次边界切分），耗时与 token 消耗均高于日常自动整理；它只处理 `DSH_HOME/sessions` 下符合条件的历史文件，无法恢复已被删除的会话，也不会读取归档会话或子代理内部记录。若历史很长而模型额度有限，可先用 `maxSessions` 试跑，或分批多次运行。启动阶段的同步扫描阻塞、无取消入口及重启丢进度见“历史回填的范围与行为”。
- 默认不限记忆总条数（`maxMemories: 0`），记忆会随长期使用持续增长；注入条数仍受 `maxInjected` 限制，整理时展示给模型的已有记忆仍受 `maxPromptMemories`（默认 200）限制——条数非常多时，较旧记忆可能不再进入每次整理的去重/更新上下文，这些未被展示的旧记忆也不会被新模型答案通过模糊合并改写。建议定期在面板审阅清理，或按需设置合理的正数上限。无限增长会增加存储体积与检索耗时；管理接口每次返回全部记忆，客户端在面板打开且页面可见时约每 4 秒轮询一次，面板关闭时仍约每 15 秒轮询一次（页面隐藏时暂停），条数很多时请特别留意流量与 CPU 开销。
- 目前不支持导入/导出、记忆有效期/自动过期、多用户或多个记忆库。
- 管理 API 只接受 owner；通过远程共享页面的非 owner 身份打开时，侧栏入口仍会出现，但读取会提示无权限。

## 开发与验证

需要 Node.js 24。无需安装依赖，无需构建步骤，纯 ESM Host 代码 + 浏览器端 `window.__ModuleLoader__` 模块。

```bash
npm test
```

等价于：

```bash
node --test tests/core.test.mjs tests/extractor.test.mjs tests/backfill.test.mjs tests/host.test.mjs
```

CI（`.github/workflows/test.yml`）在每次 push 与 pull request 上用 Node.js 24 做语法检查并运行同一套测试。测试覆盖纯策略、模型调用适配、历史切块、`MemoryStore` 存储/并发逻辑，以及 Host 自动整理从模型快照到写回的关键接线；浏览器面板和真实 DSH 进程集成不在 Node 测试内，改动它们后请按 [CONTRIBUTING.md](CONTRIBUTING.md) 的手工清单在测试 profile 验证。发布了新版本时请同步检查 `engines.dsh` 是否仍与已验证的 DSH 版本一致。

目录：

- `index.js` — Host 入口：事件监听、自动整理、上下文注入、`memory` 工具、HTTP API。
- `lib/core.js` — 配置校验、提示词、JSON 解析、相关性与去重策略。
- `lib/store.js` — `storageDomain` 领域适配与串行写队列。
- `lib/extractor.js` — 通过 `ctx.llm.prepareCall()` 调用整理模型。
- `lib/backfill.js` — 读取历史 Session 日志、筛选、按轮次切块，供显式历史回填使用。
- `client.js` — 侧栏「记忆」入口与完整管理面板。
- `locale/*.json` — 插件管理器展示的标题与描述（中/英）。
- `tests/*.test.mjs` — 使用 Node 内置测试运行器的回归测试。
- `.github/workflows/test.yml` — GitHub Actions 持续集成。
- `SECURITY.md`、`CONTRIBUTING.md` — 私密报告渠道与开发约定。

## 版本与兼容性

- **v1.0.1（当前）**：适配 DeepSeek Harness `0.4.0-alpha.1`，`engines.dsh` 更新为 `^0.4.0-alpha.1`。已在 DSH `0.4.0-alpha.1` 上验证插件加载、已有记忆读取与运行时注入、`memory` 工具、历史回填模型调用和侧栏入口。
- **v1.0.0**：首个开源版本，支持 DSH `0.3.0-rc.4`。
- DSH 仍处于预发布阶段。升级 DSH 后如果插件被拒绝加载，请查看插件页的版本提示，并核对本节的已验证版本；本插件不使用版本豁免。

## 许可证

本项目采用 [MIT License](LICENSE)，Copyright © 2026 Genchen-Arch。你可以按许可证条款使用、复制、修改、合并、发布、分发、再许可及销售本软件，但需在副本或重要部分中保留版权声明与许可声明；软件按“原样”提供，不含担保。

欢迎提交 issue 与 pull request；参与前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题请按 [SECURITY.md](SECURITY.md) 报告。

## English summary

**Auto memory** is an unofficial community plugin that adds ChatGPT-style long-term memory to DeepSeek Harness, released under the [MIT License](LICENSE) (Copyright © 2026 Genchen-Arch). Version `1.0.1` requires DSH `0.4.0-alpha.1` or a later compatible `0.4.x` release within the declared `engines.dsh` range. Install it from the sidebar **Plugins → Add plugin** using the Git address `github:Genchen-Arch/dsh-auto-memory`, or add a local checkout by absolute path. The plugin has no runtime dependencies, build step, or install scripts; tests need Node.js 24 and run with `npm test`.

After every completed main-session turn, a small background model call decides which durable facts about the user are worth keeping and reconciles them against existing memories. A deterministic post-pass deduplicates near-identical additions (turning them into updates), validates ids, protects pinned memories from automatic deletion, enforces any optional capacity limit (unlimited by default), and ignores malformed operations. Each model prompt snapshots opaque revisions of the memories it shows; writes are applied only if those memories have not been edited, deleted, or updated by another extraction or backfill in the meantime, so stale model output is counted as `stale`/`skipped` and never overwrites newer content. Relevant memories are selected locally (bilingual lexical matching, pin priority, category boosts and recency; core fallback for new sessions) and injected as hidden runtime context before each model step.

Use **Memory** above the account row at the bottom of the sidebar to search, add, edit, pin, or delete memories, or let the model use the `memory` tool. Turning **Automatic memory** off stops both automatic review and automatic injection; existing memories stay manageable and the `memory` tool keeps working. **Automatic review is enabled by default on first enable.** It sends the turn's user/assistant text and existing memories to the selected review model. Memories are stored in the DSH profile through `storageDomain` as **unencrypted plaintext JSON** under `DSH_HOME/storages/auto_memory.json`; protect that file with OS account permissions. Prompt-only secret filtering is not a deterministic guarantee, and injected memory text persists in session logs, backups, or provider-side copies that a delete from the memory store does not scrub. Relevance is lexical rather than embedding-based; only completed ordinary sessions are reviewed; failures never interrupt a turn. See the Chinese sections above for full installation, configuration, privacy, and limitations.
