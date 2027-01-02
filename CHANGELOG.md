# Changelog

## Unreleased

## 0.8.0 - 2027-01-02

对齐 Desktop **0.4.1-alpha.2**（Cordis `4.3.1-alpha.3`），删掉被官方取代的功能，保持插件整洁无冗余。兼容范围仍是 `>=0.4.0-rc.1 <0.5.0-0`；仍需要旧删除/编辑入口或使用旧 Desktop 的用户请安装 `0.7.4`。

### Removed

- **会话删除菜单与 RPC：** Desktop 0.4.1-alpha.2 已提供官方永久删除会话、确认框、子会话 / 侧边对话与写锁处理，以及 `workspace/session-deleted` 事件。插件不再注册自己的会话菜单项、确认框、`deleteSession` Remote 与相关样式/文案；只保留官方事件后的插件数据清理（检查点、上下文排除规则、会话移动备份、浏览器/远程/审批/保活会话状态、projection cache 与 spill）。
- **自带的 Monaco 文件编辑与文件编辑 RPC：** 官方侧栏 CodeMirror 已支持原地编辑、冲突确认与外部改动刷新，并通过条件 `workspaceFiles.writeBytes` 保存。删除 `vendor/monaco`、`fileEdit` 动作 / 标签页 / RPC / 路由 / 主题，以及旧的「附加目录」标签页、附加目录存储与增删目录 RPC（目录仍由官方 **编辑工作区** 管理）。
- **`sessionDelete` / `fileEdit` 开关：** 新增 `workspaceFiles` 开关（默认开启），只控制多文件夹工作区树（把工作区每个文件夹列成同一棵树的并列根目录，点击用官方预览/编辑器打开）。功能开关总数 16 个。

### Changed

- **Cordis thenable Fiber：** `ctx.plugin()` / `ctx.inject()` 返回 thenable Fiber；插件保留 Fiber 引用再 `await` 供卸载时释放，避免在 alpha.3 下拿到 `void`。同步升级 devDependencies 到 `0.4.1-alpha.2`、Cordis `4.3.1-alpha.3`、cordis 插件 `1.3.1-alpha.3`。
- **会话移动：** 菜单项改为官方 `ctx.contextMenus.register` 的 `session.move` 动作（含官方菜单图标与禁用态），不再占用 legacy Session 菜单 slot。
- **右侧栏标签页：** 用量、上下文、浏览器 Agent、检查点时间线标签页声明 `keepMounted: true`，切换会话或隐藏时保留状态。
- **划词引用：** 适配官方文件预览与官方 CodeMirror 编辑态（`contenteditable`），保持预览 / 编辑 / 终端引用；对话正文继续使用官方划词引用。
- **工作区文件写入：** `browser_collect` 的 `saveTo` 继续通过插件写入工具保存，保留 `{ createMode: 0o644 }` 与当前会话沙箱策略；普通自编辑限制移除，只保留采集结果写入上限 64 MB。

### Docs

- README、功能详解与开发说明改为 16 个功能开关、`workspaceFiles`、官方删除会话与官方文件编辑；兼容表新增 `0.4.1-alpha.2 → 0.8.0`，旧宿主指向 `0.7.4`。
- 删除已下线的文件编辑 / 删除会话截图与脚本条目。

### Verified

- `pnpm check` 通过：210 个测试文件 / 1540 个测试、typecheck、构建、打包校验（`dsh-agent-enhancer-0.8.0.tgz`，约 1.5 MB）。
- Desktop 0.4.1-alpha.2 本地真机冒烟：插件页显示 `v0.8.0` 运行中；设置页 16 个开关含「工作区文件」；官方 CodeMirror 编辑按钮在代码渲染器可用、Markdown 需切到「代码」；编辑态划词出现「引用文本」；会话右键菜单同时有插件「移动到工作区」和唯一官方「删除」。


## 0.7.4 - 2026-12-30

占用侧栏改成完整一页，并把运行进度和 Mac 通知收成当前用法。兼容范围仍是 `>=0.4.0-rc.1 <0.5.0-0`。

### Changed

- **上下文占用：** 点占用环仍打开官方系统 / 工具 / 消息卡片。点分类行打开右侧栏占用报告：上下文大小、已用 token、窗口余量、占用环形图，以及各类占用（含压缩后的对话）。报告和条目列表共用完整侧栏，按一整页连续滚动；可筛选、搜索，点开后在侧栏阅读全文。窗口将满时提示剩余空间。会话已经压缩过时，侧栏有 **压缩摘要**。压缩上下文用图标，悬停查看说明。测试：`tests/context-judgment.test.ts`、`tests/context-inspect.test.ts`、`tests/context-enhance-meter.test.ts`、`tests/context-right-tab.test.tsx`。
- **运行进度：** 「暂停后续」和「工具保活」合成一个默认开启的开关。输入框上方显示当前步骤与用时，并用暂停 / 继续图标拦住后续模型调用；当前回复与已发出的工具仍会跑完。悬停说明挂到页面外层，避免输入区跟着抖动。用户消息上不再放暂停按钮。官方发送 / 停止不变。远程「暂停 / 继续」跟随这个开关。旧的保活开关不再读取。回合已经结束且没有子代理在跑时，残留的暂停会放开，下一句用户消息不会被悄悄拦住。测试：`tests/run-progress-dock.test.tsx`、`tests/soft-pause-idle.test.ts`、`tests/tool-alive-settings.test.ts`。

### Fixed

- **上下文占用：** 压缩进行中时，图标改为官方转圈，长时间压缩时能看出仍在进行。测试：`tests/context-right-tab.test.tsx`。
- **建议下一条：** 占位提示可以换行，输入框会跟着长高，不再把超出一行的建议收成省略号。测试：`tests/prediction-placeholder.test.tsx`、`tests/client-css.test.ts`。
- **运行通知（Mac）：** 插件宿主是 Node 进程，加载不了 Electron `Notification`，所以失焦提醒改由 Desktop 窗口发出系统通知。点击后打开对应会话；首次会请求通知权限，被拒绝则回到窗口后用提示条补一条。微信远程的桌面提醒走同一条路径。Windows 上的允许 / 拒绝 / 短答不变。测试：`tests/run-alerts-deliver.test.ts`、`tests/run-alerts-pending-notify.test.ts`、`tests/run-alerts-rpc.test.ts`。

### Docs

- README 与开发说明增加 DSH Desktop 与插件版本对照表，旧宿主可按表安装对应插件。
- 功能说明改为输入框上方的运行进度条。
- 功能说明与远程控制说明补充 Mac 系统通知由 Desktop 窗口发出，点击后打开对应会话。
- 功能说明改为点占用环打开官方占用卡片；右侧栏用完整显示区域连续展示占用报告和条目列表、详情。

## 0.7.3 - 2026-12-29

对齐 Desktop **0.4.1-alpha.1** 的文件保存，并把建议下一条、工作区多文件夹浏览和检查点恢复收成更接近成熟编码助手的用法。兼容范围仍是 `>=0.4.0-rc.1 <0.5.0-0`。

### Fixed

- **Desktop 0.4.1 保存失败：** 工作区文件写入现在带上 `{ createMode: 0o644 }`。0.4.1 拒绝省略该参数的 `writeText`；0.4.0 仍把没有 `kind` 的第三参数当作普通写入。文件编辑、工作区其他文件夹保存和 `browser_collect` 写回都走这条路径。测试：`src/host/file-edit/io.test.ts`。
- **建议下一条显示不稳：** 生成的建议改到官方空输入框占位提示里。`Tab` 仍只填入草稿、不发送。输入后再删空、切换会话或重挂输入框，同一回合的建议会重新出现。新回合、Escape、官方菜单或关闭预测会收起它。测试：`tests/prediction-placeholder.test.tsx`、`tests/prompt-session-predict.test.ts`、`tests/predict.test.ts`。
- **优化图标偶发变小：** 优化按钮在官方小按钮样式后加载时仍保持 16px。测试：`tests/optimize-icon-size.test.ts`。
- **检查点撤销绕：** 每个会话只保留一个恢复点。再恢复另一轮会替换它；一次撤销结束恢复，恢复之后新做的回合保留。旧构建留下的嵌套 `previous` 也按当前恢复处理，同一次撤销清掉。文件冲突时仍可只撤销对话。测试：`tests/checkpoint-service.test.ts`、`tests/checkpoint-chain-files.test.ts`、`tests/rollback-components.test.tsx`、`tests/rollback-timeline.test.tsx`。

### Changed

- **工作区文件：** 打开文件编辑且工作区有多个文件夹时，**工作区文件** 把每个文件夹列成同一棵树里的并列根目录，会话目录在前；文件预览旁的目录树也一样。搜索仍覆盖会话目录。单独的「附加目录」指南入口不再出现；增删文件夹仍在官方 **编辑工作区**。测试：`tests/workspace-files-extra-roots.test.tsx`、`tests/extra-folders-official.test.ts`。
- **宿主对齐 0.4.1-alpha.1：** 开发依赖升到 `0.4.1-alpha.1`，Cordis `4.3.1-alpha.1`。会话快照测试夹具改为 `inbox`。peer 范围不变。

### Docs

- README / 功能详解改为占位提示里的建议下一条，以及工作区多文件夹浏览。
- 开发说明注明当前按 `0.4.1-alpha.1` 构建，保存带 `createMode: 0o644`。

## 0.7.2 - 2026-12-27

飞书 SDK 改为按需下载，普通安装不再拉取带 postinstall 的 `protobufjs`。

### Fixed

- **插件安装被 protobufjs 构建脚本拦住：** `@larksuiteoapi/node-sdk` 不再作为安装依赖。第一次连接飞书（以及升级后本地还没有组件的启动）会校验凭据，再把固定的 1.76.0 运行时下载到 `plugin-data`，核对每个包的 sha512 后解压加载；下载失败不保存凭据，可以重试。微信 / Telegram 不受影响。测试：`tests/remote-feishu-sdk-install.test.ts`、`tests/remote-feishu-lazy.test.ts`、`tests/remote-feishu-channel.test.ts`、`tests/remote-panel.test.tsx`。

## 0.7.1 - 2026-12-27

Desktop **0.4.0-rc.1** 上的会话删除 / 移动、附加目录与文件编辑修正。

### Fixed

- **官方会话删除：** 删除改走 `workspaceRegistry.deleteSession`。空闲但仍打开的会话会先从官方 session store 卸下，等写入句柄关闭后再删；运行中或等待中的会话仍拒绝。官方删除会连带子会话 / 侧边对话，插件按返回的每个 id 清理自有数据，包括 `session-move-backup/<sessionId>`。`workspace/session-deleted` 也会再清一次。测试：`tests/session-delete.test.ts`。
- **会话移动：** 空闲会话先卸下再改日志；移动后改跟目标工作区的 `environment/change`，侧栏标题保持不变。卸下后释放仍挂在会话控制器上的空闲 Agent，下一条消息从改写后的日志恢复。测试：`tests/session-move.test.ts`。
- **附加目录：** 侧栏附加目录改为浏览官方工作区里除会话目录以外的文件夹，增删回到 **编辑工作区**。空白会话尚未开始第一轮时，工作区内修改的保存也会带上这些官方附加根。测试：`tests/extra-folders-official.test.ts`、`src/host/file-edit/io.test.ts`。
- **检查点时间线：** 无文件回合按该回合 `turn/start` 的记录时间显示，不再在首次列出时写成当天。测试：`tests/checkpoint-capture.test.ts`、`tests/checkpoint-service.test.ts`。
- **关于页版本：** 插件自报版本与 `package.json` 对齐。

### Changed

- **文件编辑：** 编辑栏对齐官方预览：语言名、查找、复制、换行；编辑器跟随 Desktop 主题。测试：`tests/file-edit-theme.test.ts`。
- **Mac WebKit 诊断：** 侧栏在启动前探测 Playwright WebKit；Auto 在缺引擎时说明将改用 Chrome。测试：`src/host/browser-agent/diagnose.test.ts`。

## 0.7.0 - 2026-12-27

适配 DeepSeek Harness Desktop **0.4.0-rc.1** 的里程碑：peer / 开发依赖切到 `>=0.4.0-rc.1 <0.5.0-0`，不再声称兼容 0.3.x。

### Changed

- **宿主对齐 0.4.0-rc.1：** 开发依赖对齐 `0.4.0-rc.1`、cordis `4.3.0`、cordis 插件 `1.3.0`、打包的 schemastery `3.21.0`。
- **工作区主目录：** Desktop 0.4 的 workspace 记录不再带 `path`，改为 `defaultEnvironmentId`；会话移动与网页聊天导入改为读取 `workspaceRegistry.environments.mainDirectory`。
- **网页聊天导入：** 带历史的会话改为 `sessionData.create` + `agents.createFromData`；`agents.create({ seed })` 在 0.4 会抛 `AGENT_INVALID_OPTIONS`。
- **Cordis / LLM：** 客户端 inject 关联键改为 `remote:session` 等形式；checkpoint 的 `MessageSourceMap` 扩增到 `@deepseek-ai/dsh-llm/types`。

### Docs

- README / 开发说明的兼容范围改为 DSH `>=0.4.0-rc.1 <0.5.0-0`。

## 0.6.5 - 2026-12-19

### Changed

- **浏览器批量采集限额可配置：** `browser_collect` 单次限制不再写死：**浏览器控制 → 工具与采集 → 采集限额** 可调默认页数 / 默认条数（默认 10 页 / 200 条）与最大页数 / 最大条数 / 最大字段数（默认 2000 页 / 100000 条去重结果 / 200 字段；可设范围 1–10000 页、1–1000000 条、1–1000 字段），修改立即生效，默认值不会超过对应最大值；采集操作超时余量提高到 30 分钟，`saveTo` 采集结果写入上限为 64 MB（普通文件编辑仍为 2 MB）。测试：`collect.test.ts`、`tools-collect.test.ts`、`io.test.ts`、`components.test.tsx`。

### Docs

- README / README.en 精简为快速概览，详细功能拆分到 `docs/features.md`、`browser-control.md`、`remote-control.md`、`web-chat.md`、`development.md`（各含 `.en.md`）；清理仓库内真实第三方站点 / 品牌示例；CLI 安装示例改为 `@0.6.5`。

## 0.6.4 - 2026-12-18

### Added

- **浏览器批量采集（`browser_collect`，随浏览器控制开启，默认开启）：** 智能体可按条目 / 字段 CSS 选择器，在一次工具调用里由宿主连续翻页（`nextSelector`）、按 URL 模板（`urlTemplate` + `{page}`）或无限滚动（`scroll`）提取重复条目，跨页去重并可选写入工作区文件（按扩展名输出 CSV / JSON / JSONL / Markdown；`saveTo` 支持 `{date}` / `{time}` 占位符）。默认只返回紧凑预览与保存路径，不逐页截图；默认屏蔽图片 / 字体 / 媒体请求提速（`blockResources: false` 可关闭）；仍走单次审批、只读标签拒绝、官方权限预设与工作区文件沙箱，不自动登录或绕过验证码。`urlTemplate` 可开 `concurrency` 1–4 并发抓页（仍按页序合并去重），所有加载可按 `retries` 0–3 重试超时/5xx/408/429。
- **采集配方可复用（`saveRecipe` / `recipe` / `browser_collect_recipes`）：** 用完整配置跑一次并加 `saveRecipe: "名称"` 即可保存（同名更新）；下次 `browser_collect { recipe: "名称", maxPages?, maxItems?, saveTo?, startPage? }` 直接复用，不再让模型重新给选择器。配方存 `plugin-data/<包>/collect-recipes.json`（最多 50 个，不含页面内容/截图，记录最近一次运行结果），支持 `browser_collect_recipes` 的 list / delete / rename。**侧栏「采集模式」列表**可在右侧栏浏览器面板查看已保存配方（来源、字段、限额、保存路径、上次结果），并支持重命名、删除或一键「发给智能体」把运行请求填入输入框（实际采集仍由工具调用与审批控制，面板不直接运行）。测试：`collect.test.ts`、`collect-recipes.test.ts`、`tools-collect.test.ts`、`browser-agent-collect-recipes-runtime.test.ts`、`browser-agent-collect-e2e.test.ts`。
- **后台静默运行（`browserAgentHeadless`，默认关）：** 浏览器控制独立页签 → 「浏览器与运行方式」新增开关，开启后专用 Playwright 浏览器以无窗口模式运行，适合定时任务与批量采集；仍使用同一专用 profile、上下文与审批/沙箱规则；运行时切换开关会重启并对齐专用浏览器。`browser_screenshot` 仍可用。测试：`browser-agent-preference-remount.test.ts`、`browser-agent-driver-setting.test.ts`。
- **浏览器控制独立设置页签：** 原来折叠在「功能」页浏览器控制行下的全部高级设置移到独立 **浏览器控制** 页签，分「浏览器与运行方式 / 工具与采集 / 无人值守授权」三组；「功能」页保留总开关，并新增「浏览器设置」按钮/页签一键跳转。总开关未开时页签提示并可直接跳回功能页。既有 `browser_collect`、调试、演示录制、采集失败推送、闲置关闭与无人值守额度配置全部迁入，无新增开关。
- **演示流程转快速采集配方：** 右侧栏已保存的演示流程菜单新增「转为快速采集」。只包含打开页面 + 翻页点击（下一页 / 加载更多）或滚动（PageDown / End）的流程会由宿主直接探测当前页面重复条目与字段（`title` / `url` / `price` / `score` / `image` / `text` 等），先试采集一页确认有结果，再保存为同名 `browser_collect` 采集配方（同一 `collect-recipes.json`，之后 `browser_collect { recipe }` 运行，不再消耗模型）；含表单、筛选或其他点击的流程会指出具体第几步无法转换并建议保留演示流程。测试：`tests/demo-to-collect.test.ts`。

### Fixed

- **同主域名不同二级域名仍重复弹审批：** 「允许本站本次会话」和无人值守授权之前按精确 origin（scheme + host + port）记录，`hotel.example.com` 允许后切到 `www.example.com` / `example.com` 又会弹卡。现在统一按 `siteKeyOfUrl` 的站点键（scheme + 可注册主域名）授权，同主域名的二级域名在本次会话内共享；`com.cn` 等多段公共后缀仍按各自主域名区分，localhost 与 IP 保留端口。测试：`tests/browser-agent-approval.test.ts`、`approval-grant.test.ts`。
- **浏览器操作审批卡样式不统一：** 之前是右下角独立小卡（“浏览器操作待批准”普通白底），与清晰审批的 composer 同款卡不一致。现在 `BrowserApprovalGate` 的待批准通过 `BrowserApprovalPending` 发布到 composer 审批卡座位，复用同一套“等待审批”警示条 / 摘要 / 操作行布局（带目标缩略图；拒绝 / 允许本站本次会话 / 允许本次）；后台会话的浏览器审批也会出现在当前会话并注明「来自会话」与「打开会话」；原浮动审批卡移除，仅保留标签冲突与人工继续横幅。测试：`tests/browser-approval-card.test.tsx`。
- **浏览器审批卡 60 秒就随工具超时消失：** 多数带审批的浏览器工具沿用了默认 60 秒工具预算，用户暂时离开时审批卡会被工具超时直接取消且只报通用超时。现在 `BrowserApprovalGate` 有自己的 **15 分钟**审批等待（与 `browser_ask_user` / 登录等待一致）；超时返回明确的「等待批准超时（15 分钟），本次浏览器操作未执行」，审计记为 error，不再伪装成用户拒绝；带审批的工具预算拆为等待 + 操作余量（普通变更 15+1 分钟，`browser_collect` 15+3 分钟，`browser_demo_recipes` 15+15 分钟）；`browser_extract` 的登录人工暂停也补到 15 分钟，与 `browser_snapshot` 对齐。测试：`tests/browser-agent-approval.test.ts`。
- **后台会话审批只弹 Windows 通知、看不到自定义审批卡：** 审批属于非当前打开的会话时，官方 composer 审批卡位于那个会话里；现在直接复用同一张清晰审批卡接管当前会话的输入区（与普通审批完全同一界面），标题栏注明「来自会话：…」并带「打开会话」，支持允许一次 / 此次对话都允许 / 拒绝 / 查看原始参数；打开来源会话后卡片迁移过去由那边 composer 接管，不会重复；当前会话已有自己的提问/审批时不会覆盖；远程与桌面仍共用同一次决定。测试：`tests/clear-approval-background-card.test.tsx`。
- **不提「浏览器 / 打开」等字眼的请求不触发浏览器控制：** 系统提示词明确：只要给出网站名或链接并要查询、对比、统计、采集或保存实时页面数据（例如「查一下某网站上的条目列表，统计并保存 CSV」），就直接用 `browser_navigate` → `browser_collect` / 快照，不要求出现「浏览器」字样，也不要改用 CUA 或 PowerShell 抓页面。已用自然提示词实测触发 `browser_navigate`。测试：`tests/browser-agent-prompt-natural.test.ts`。
- **切换浏览器控制等开关需要重启才生效：** Cordis 对仅含 `.volatile()` 字段的配置更新只原地更新引用并派发 `loader/volatile-update`，不会走 `internal/update`。之前运行时只监听 `internal/update`，导致在设置里打开/关闭「浏览器控制」或切换专用浏览器 / 后台静默后，工具与提示直到重启 Desktop 才变化。现在同时监听 `loader/volatile-update` 并同步运行时，开关与高级选项立即生效。
- **浏览器采集首屏也屏蔽媒体：** `browser_collect` 在启动/对齐驱动时不再先以未拦截资源的页面预加载一次起始 URL；改为空白启动后先装资源拦截路由再导航，图片 / 字体 / 媒体从第一页就被阻断，也避免首屏重复加载。同步修正了首屏预加载触发的批准摘要与等待时间。
- **采集统计更省心：** `browser_collect` 保存文件时，≤25 行的小结果会在工具返回里直接列出全部行（之前固定只给 3 行，模型统计时还得另读文件）；更大的结果仍只给 3 行预览 + 文件路径。浏览器提示词也明确：已打开/已知 URL 的网页直接用 `browser_*`/`browser_collect`，不要让模型改走 PowerShell 抓 HTML 或自写 Playwright 脚本；统计大文件前先读保存的文件。
- **采集失败截图推送（`browserAgentCollectEvidence`，默认开）：** 设置 → 浏览器控制 → 工具与采集新增开关；在 `browser_collect` 遇到 0 条结果、页面加载失败、部分页失败或首页加载异常时，通过远程控制给已绑定聊天推送一段文字摘要，并在 Telegram（`sendPhoto` 上传）与飞书（`im/v1/images` 上传 + 图片消息）附上当时页面截图（微信仅文字摘要，不落盘、不写调试日志）；同一会话 15 秒内最多推送一次，审批被拒 / 取消 / 选择器错误不推送，证据推送失败不影响采集本身。测试：`tools-collect.test.ts`、`telegram-transport.test.ts`、`remote-feishu-transport.test.ts`、`remote-hub.test.ts`。

### Docs

- README / README.en CLI 安装示例改为 `@0.6.4`。

## 0.6.3 - 2026-12-18

### Changed

- **适配 Desktop 0.3.0-rc.4：** 开发依赖对齐 `0.3.0-rc.4`、cordis `4.2.1`、cordis 插件 `1.2.1`、打包的 schemastery `3.20.1`；peer 范围仍是 `>=0.3.0-rc.1 <0.4.0-0`，已安装旧候选的 Desktop 仍可加载。
- **定时提问停表和超时通知：** `0.3.0-rc.4` 给阻塞提问加了 Host 截止时间（CUA 系统输入 / 应用授权默认 30 秒，到期会按 `ASK_TIMED_OUT` 失败）。远程控制在某个已绑聊天操作时调用官方 `holdTimeout` 暂停正在倒计时的提问，相当于在桌面卡片上移动指针；只是把卡片推到聊天里不会暂停，没人理会仍按官方超时规则失败。截止时间到或调用被取消时，远程卡会撤下并向聊天推送「问题已超时 / 已取消，未采纳任何回答」（带 `详情` 按钮），之后再点旧码不会当成决定；Windows 通知里的待答项也会一并清掉。

### Fixed

- **超时后远程卡片残留：** 之前官方定时提问到期后，IM 里的问题卡仍停在「待决定」，还会挡住同一任务的下一次提问；桌面端的官方通知待答也不会在超时后清除。

### Docs

- README / README.en CLI 安装示例改为 `@0.6.3`。

## 0.6.2 - 2026-12-13

在 0.3.0-rc.1 线上补齐长任务可见性与审批可读性：工具保活、清晰审批，并收紧建议下一条口吻与 Windows 运行通知动作。

### Added

- **工具保活（`toolAlive`，默认开）：** 整轮任务跑久时（含「启动后轮询」），在输入框上方显示本步 / 最近步骤，以及从该步开始执行起的累计用时；起点取会话轨迹 `SessionEvent.time`，与官方「深度搜索中」整轮用时区分。约 30 秒仍无新输出时补充「仍在执行」。不改官方工作详情，不替换官方终端块。
- **清晰审批（`clearApproval`，默认开）：** 在 composer 座位用与官方同款的审批卡，先给出命令 / 路径 / 网址的可读摘要，原始参数默认折叠；允许一次 / 此次对话都允许 / 拒绝；Enter 允许一次、Esc 拒绝；超时回退官方卡。与远程控制同时开时，桌面卡与 IM 推送共用这一次决定。
- **Windows 运行通知可操作：** 待批准时可在系统通知里允许一次 / 拒绝；待回答时可短答（Electron 支持时）；点通知会回到对应会话。描述优先用本次对话内容，不用会话任务名。

### Fixed

- **建议下一条变成助手反问：** 预测提示改为强制用户口吻（可直接发送的祈使句 / 决定），禁止「要我…吗？」一类助手客套。
- **检查点恢复对话框底部按钮被裁切：** 加宽弹层并避免页脚按钮换行裁切。

### Docs

- README 功能表 / 开关列表补上 `toolAlive` 与 `clearApproval`；CLI 安装示例改为 `@0.6.2`。

## 0.6.1 - 2026-12-12

与 **0.6.0** 同内容。发布后 registry / CDN 刷新偏慢，误判为「staged 未上线」又推了一版；**请装 `0.6.1`（或任意已存在的 0.6.x）即可**，功能相同。

## 0.6.0 - 2026-12-12

适配 DeepSeek Harness Desktop **0.3.0-rc.1** 的里程碑：peer / 开发依赖切到 `>=0.3.0-rc.1 <0.4.0-0`，让出官方已覆盖的壳层，并修 0.3 弹层 Portal 带来的上下文钻取。

### Changed

- **宿主对齐 0.3.0-rc.1：** `engines.dsh`、peer 与 `@deepseek-ai/*` 开发依赖统一到该候选线；设置入口、模型目录、会话 API（含 `Session.fromData`）等按 0.3 源码差异改接，不再声称兼容 0.2.x。
- **输入历史让给官方翻看：** 本插件只保留 `Alt+R` 搜索历史；`↑↓` 翻看交给 Desktop 自带行为。
- **MCP 连接器壳层移除：** 不再在左侧栏提供本插件的「连接器」页与 `mcpConnectors` 开关；请用 Desktop **插件 → 连接器**（`@deepseek-ai/dsh-client-ui-connectors`）。功能页开关从十七项减为十六项。
- **保留本插件远程控制：** 微信 / Telegram / 飞书仍走本插件「远程连接」页（Desktop 安装默认不挂官方 Web「远程连接」；实验 IM 包也不在 Desktop 默认安装里）。

### Fixed

- **上下文 / 用量 / 会话统计点行打不开右侧明细：** 0.3 把 Composer 浮层挂到 `body > [data-document-portal]`，旧选择器只找 `body > [role=dialog]`，点「系统提示词 / 工具定义 / 对话消息」等行没有反应。现已同时认 Portal 内外的 dialog。

### Docs

- README / 徽章 / CLI 安装示例改为 DSH `>=0.3.0-rc.1 <0.4.0-0`；工作区说明改为指向官方连接器。

## 0.5.4 - 2026-12-06

### Added

- **移动到工作区：** 会话菜单 ⋯ → **移动到工作区**，把冷会话真搬家到另一个已有工作区：历史与 Session ID 不变，日志目录迁到目标项目键下，之后的工具在新工作区目录执行。运行中的会话需先停掉；设置 → 功能里有独立开关（`sessionMove`，默认开）。

### Fixed

- **移动时报 remote unavailable：** 客户端 Typert 远程清单漏登记了 `listSessionMoveTargets` / `moveSession`，代理建不出来。两端现已对齐。
- **搬家后 attach 仍校验旧 cwd：** 官方 `workspaceRegistry` 会缓存 header；磁盘改写后若不刷新缓存，目标工作区 attach 会因源目录已不存在而失败。现在在 attach 前把改写后的 header 写回缓存。
- **Windows `desktop:link` 偶发拒绝访问：** 解包后 `cmd move package→pkg` 可能被杀软短暂锁住。改为 Node `renameSync`，失败则重试并以复制回退。

> 注：`0.5.3` 与 `0.5.4` 内容等价；后者是 registry 刷新慢时的重复发布，不是「0.5.3 未上线」。

## 0.5.2 - 2026-11-28

### Added

- **桌面端远程状态胶囊：** 聊天界面常驻一枚极小的状态按钮，显示远程开 / 关和已连接的渠道数，鼠标悬停可看渠道与绑定聊天数量。离开电脑前点一下开启，回到电脑前点一下关闭，IM 随即不再收到消息；状态与设置页的开关是同一份配置，不用进设置页查绑定情况。
- **按渠道暂停 / 恢复：** 胶囊旁边的小箭头展开渠道菜单，可以单独暂停微信 / Telegram / 飞书中的某一个；设置页每个渠道卡也加了同样的开关。暂停只停掉该渠道的连接，凭据和绑定都保留，其他渠道照常工作。
- **胶囊跟随功能总开关：** 设置里的「远程控制」是插件功能开关；关掉后胶囊会完全隐藏，不再常驻。胶囊自己的按钮改为只控制渠道消息的启停（全部恢复 / 全部暂停），小箭头仍可单独控制某个渠道，不再改写功能开关。

### Fixed

- **总开关关闭时打不开渠道菜单：** 胶囊的小箭头之前在远程关闭时被禁用，导致只能一键全开、无法只打开某一个 IM。现在箭头始终可用；在关闭状态下点某个渠道，会先打开总开关，再单独启用这个渠道，其他渠道仍保持暂停。
- **按渠道开关不稳定：** 之前渠道开关只存在运行时，总开关重新打开时宿主可能先把所有渠道拉起来，导致「点一个却全开 / 开两个」。现在每个渠道有独立的持久化配置（`remoteWeixinEnabled` 等），宿主启动前就按配置决定哪些渠道上线；从全关状态点某个渠道会一次性写入「总开关开 + 仅该渠道开」。配置写入失败会重试且不伪装成「已开启」，避免界面状态和宿主不一致。渠道逐个上线时胶囊显示「远程连接中」，不会让人误以为只开了其中一个。

## 0.5.1 - 2026-11-28

### Fixed

- **远程审批把桌面挡住了：** 之前只要有渠道连着并绑定了聊天，插件的水线钩子就自己返回等待远程决定，桌面不会显示审批 / 提问卡片；人回到电脑前必须退出远程控制才能继续。现在远程和桌面**同时收到**：谁先批准/拒绝或回答就按谁的算；桌面处理完会清掉远程那张卡，避免晚点的手机点击重复决定。
- **新会话的首次审批没有推到远程：** 会话刚建立、宿主索引还没列出来时，审批会被当成「未知会话」直接交给桌面，微信 / Telegram / 飞书都收不到卡。现在遇到未知会话会先重新拉一次会话列表再判断。
- **两端审批结果不同步：** 桌面处理完审批后，IM 那张卡没有下文；反过来 IM 处理完，桌面的选择框还是未选状态。现在桌面批准 / 拒绝 / 回答后会向所有已绑定聊天推一条「已由桌面批准 / 拒绝 / 回答」；IM 的决定按官方结果词（`allowed-once` / `rejected`）回传，之前返回 `approve` / `reject` 会被官方归一化成 `unavailable`，既让工具失败，也让桌面卡看起来没被选过。
- **多端审批互通：** 任何一个端（桌面、微信、Telegram、飞书）处理了审批或提问，都会给**所有已绑定聊天**补一条带来源的结果消息，例如「已由微信批准」「已由 Telegram 回答」；先处理的算数，其他端再点旧码只会得到「没有待处理的决定」。
- **IM 审批卡刚发出就失效：** 官方回答器在没有桌面卡的情况下会立刻返回 `unavailable` / 空答案，之前被当成「桌面已决定」，远程卡刚推就被清掉，看起来像 IM 根本收不到审批。现在只有真正的批准 / 拒绝 / 有内容的回答才参与竞争，其余结果忽略，远程卡保持有效。
- **推送失败不再伪装成「已连接」：** 微信 iLink 在上下文过期时主动推送返回 `ret=-2`（给用户发过消息后才恢复），Telegram 在部分网络下连不通。现在渠道状态会直接写明「推送受限：微信会话已过期，给机器人发一条消息即可恢复」或「暂时连不上 Telegram API」，不再让人误以为消息已经发出。需要稳定的主动审批建议用飞书。
- **离开电脑前提醒微信续期：** 超过 2 小时没有微信入站消息时，渠道卡会提前显示「推送可能已过期」；推送真的被 `ret=-2` 拒绝时会弹一条桌面通知「微信远程推送可能收不到」，提醒在离开前给机器人发一条消息。同一提醒 12 小时内只弹一次，收到新消息或推送成功后自动消除。

## 0.5.0 - 2026-11-26

### Added

- **远程控制（微信 / Telegram / 飞书，默认开，未绑定不工作）：** 设置 → 智能体增强 → **远程连接** 页管理渠道。微信扫码登录；Telegram 填 @BotFather 的 Bot Token 连接（长轮询，不需要公网地址）；飞书填自建应用的 App ID / App Secret 连接（长连接，同样不需要公网地址）。每个渠道生成一次性 6 位绑定码，在对应聊天里发给机器人即可把该聊天变成控制端；之后可以「任务」「切 2」「批准」「拒绝」「详情」「暂停」「继续」「回答」或直接追加指令。只操作已有会话；任务完成时会把模型最终回答推回；待办审批不跨宿主重启；每个渠道的凭据存在宿主凭据服务，不写明文文件。绑定码按渠道隔离：微信的码发给 Telegram 机器人会被拒绝且不消耗。
  - **每个完成回合都会推送回答**，不论是在桌面发起还是从聊天发起；`详情` 也会显示最近一次回答，方便远程接着处理。旧回合（插件启动前或重启前完成的）没有内存里的回答，`详情` 会回读该会话的历史记录补上，不再只剩状态。审批 / 提问（带一次性 code）、失败会额外主动推送。
  - 控制词容忍随手写法：`切1`、`切换1`、`选1`、`详情4`、`批准a3f9`，列表后单发一个数字也行；`继续优化这段` 这类句子仍按消息发送，批准不会从口头词推断。
  - 焦点跟着聊天走：选过一次后追问、`详情`、暂停/继续都作用在同一会话；选择会写进绑定记录，Desktop 重启后仍在（会话已删除则自动清掉）。没有明确焦点时，唯一一个在等你的任务会被自动选中；`详情` 会选中它显示的任务，只有一个待办时裸「详情」优先显示该待办。
  - **Telegram 按钮：** 主动推送（审批 / 提问）和命令回复都会带 inline keyboard。`任务` 给最多 8 个可点的任务按钮（活跃优先，再按最近活动），点一下等同 `切 N`；`详情` / 切换后的卡片只带这个任务的动作（暂停 / 继续 / 批准 / 拒绝 / 详情），任务列表只在「任务」里给按钮。点完会应答回调避免转圈。完整任务列表仍以文字显示（几十个任务不适合全铺按钮），其余用 `切 N`。
  - **飞书：** 设置页把**模板创建**放在最前面：开放平台首页点「创建飞书智能体应用」，机器人、权限、事件和卡片回调都会预置好，复制 App ID / Secret、发布版本、回来连接即可。看不到模板时再展开 5 步**手动配置**（填了 App ID 后直达该应用的权限 / 事件 / 回调 / 版本页面，权限清单一键复制）。只收**单聊**（群聊不作为控制端，和 Telegram 一致）；卡片按钮的点击在长连接响应里立即应答，不会一直转圈，命令仍走同一套解析。SDK 只在真正连接飞书时才加载。
  - **设置页更短：** 功能页每行保留开关和一句说明；通知级别、模型入口、远程管理这类简单项直接露出，只有浏览器控制的大量选项收进带展开箭头的「高级设置」按钮，默认折叠。渠道连接仍在「远程连接」页，开关留在功能页。

### Fixed

- **暂停没有覆盖子代理：** 暂停一个会话后，它派出去的子代理仍在自己的会话里继续发请求、继续计费，界面上却是「已暂停」。现在暂停沿 `parentSession` 覆盖子代理（只走 `origin === 'subagent'` 的子会话；普通分叉是独立对话，不受影响），并且要等所有被暂停的祖先都恢复才放行。子代理那一步被中止也不会顺手解除父会话的暂停。
- **子代理还在跑时没有暂停入口：** 父会话几秒就交接完，真正在干活的是子代理；暂停按钮只认「当前回合在跑」，于是按钮消失，你没法停。现在按钮跟踪的是**整棵树**（`agents.list()` 里状态为 running、且谱系包含当前会话的 agent），父会话空闲时也会出现，提示语会说明「暂停会让子代理停在下一步」。
- **Telegram 卡片写着「断开微信」：** 渠道卡片共用同一个断开按钮文案，微信专用词被 Telegram 一起继承了。现在统一是「断开连接」，微信和 Telegram 各自只在自己的卡片上显示自己的状态。
- **切任务后还在任务列表里打转：** `切 N` 和 `详情` 现在直接给出**这一个任务**的完整卡片（状态、待办、最近回答），下面只有暂停 / 继续 / 批准 / 拒绝 / 详情这些针对它的动作，不再把任务列表挂回按钮行。回列表仍然发「任务」；其他任务只在审批、提问或完成时主动插一条消息，不会抢走你正在看的任务。
- **重启后 Telegram 绑定凭空消失：** 绑定文件在加载时只认微信的行，Telegram 的聊天记录被静默丢掉；界面显示「已连接」却没有绑定聊天，审批也不再为它保留，用户在 Telegram 里发指令会被当成未绑定。现在每个渠道的绑定行都会在重启后恢复（焦点会话一起恢复）。

## 0.4.1 - 2026-11-21

### Added

- **无人值守额度可调（默认不变）：** 设置 → 智能体增强 → 功能 → 浏览器 Agent 新增「授权时长（分钟）」与「动作上限（次）」。默认仍是 20 分钟 / 30 次；范围 5–60 分钟、10–200 次，读取配置时同样夹取，手改配置文件也绕不过上限。长流程不必再拆成多条，短流程也能收紧。

### Fixed

- **只读标签也拦住流程重放：** `browser_demo_recipes` 运行已保存流程、`browser_demonstrate { replay: true }` 现在和 `browser_click` / `browser_type` 一样先检查只读标签。以前把一个标签设为只读后，重放一条保存的流程仍能在该标签上点击；现在会在拉起浏览器、发无人值守授权之前直接拒绝，并说明怎么解锁。

## 0.4.0 - 2026-11-21

把 0.3.20–0.3.29 的演示流程批次收口成一个里程碑：录制一次，智能体之后可以按需重放；参数用页面上的名字，日期能直接说「上周」；站点改版后它会补完并问你要不要记住；可以授权无人值守（同站点、限时、限次），每次运行也留下结果。逐条历史保留在下方。

### Added

- **最近一次运行结果：** 每个保存的流程会记下上次跑的结果（时间、成功 / 停在第几步 / 失败、完成步数），写在「运行方式」里；没跑完时行上还会有一个「上次未完成」标签。只记录计数和停止原因，不记录页面内容。

### Fixed

- **右侧面板的遮挡：** 面板里混用了两种盒模型（部分卡片、按钮按「内容宽 + 内边距」算宽），所以带内边距的步骤卡会比容器宽、步骤按钮也会高过行高、压住下一行。现在整个面板统一为 `box-sizing: border-box`；步骤卡加细滚动条并预留滚动条位置；变量行在窄宽度下换行，而不是把「改回固定值」裁掉。
- **登录被站点判为「自动化环境」：** 专用浏览器之前带着 `navigator.webdriver = true`，B 站这类登录风控会直接拒绝，即使账号密码正确。现在在页面脚本之前用初始化脚本把它覆盖为 `false`（Chromium 与 WebKit 都生效）。没有用 `--disable-blink-features` 命令行参数，因为 Chrome 会因此显示「不受支持的命令行标记」警告条。只做这一项，不引入改插件/画布噪声那类 stealth 补丁；检查更多信号的站点需要单独看。
- **无人值守授权的收尾：** 这条流程的运行如果被拒绝（例如会话权限是「仅可查看」、或批准被拒/中断），刚给出的站点授权会立即撤销，不会在之后的 20 分钟里继续放行同一站点。

### Removed

- **流程自动适应（设置里的开关）：** 移除。它会在没人看的时候改写流程；现在「无人值守」由每条流程的临时授权覆盖，修复只需在你看得到时点一次「记住」。流程文件里旧的 `autoHeals` 字段读取时忽略，已有流程不受影响。

## 0.3.29 - 2026-11-20

### Changed

- **流程列表的交互重排：** 一行只保留常用动作，其余收进「⋯」。
  - 行内：流程名（带 ▸/▾ 提示，点它展开）+ 步数 + 状态标记（待确认修复 / 无人值守）+ **运行**（主按钮）+ **⋯**。
  - **⋯** 展开一条安静的操动作条：重命名 / 删除；删除改成两步（先点「删除」，再点「确认删除」）。
  - 展开后按用途分区：**可改的值** / **运行方式**（无人值守、版本与撤销）/ **步骤**（默认折叠，点「查看 N 步」才展开）。
  - 变量行把「每次问我」从会变文案的按钮改成**带文字的复选框**（勾选即每次询问），「改回固定值」降级为文字链接。
  - 说明：菜单做成行内操作条而不是浮层——面板是滚动容器，浮层在底部会被裁掉。

## 0.3.28 - 2026-11-20

### Added

- **「允许无人值守运行」（每个流程单独开启）：** 展开保存的流程 →「允许无人值守」。开启后，智能体运行这个流程时会对**该流程录制时的站点**临时放行 **20 分钟 / 30 个动作**；流程本身和它卡住后的修复点击都不再逐次弹卡，时间或次数用完自动回到逐次批准。
  - 针对官方定时任务：任务新建的会话固定是「工作区内修改 + 允许询问」，没法改权限；现在不必改权限，授权来自你对某个流程的明确决定。
  - 默认关闭；没有记录站点的流程不能开启；密码类字段仍然停下等人（这条不变）。
  - 授权只在运行它的那个会话内有效，换站点、换会话都不生效。

## 0.3.27 - 2026-11-20

### Fixed

- **权限判断同时读审批策略：** 除了权限预设名，浏览器工具现在也读官方审批策略（`approval.effectivePolicy`）。`never`（从不询问）视为完全访问，所以「工作区内修改 + 从不询问」这类自定义组合、以及未来新增的预设，都不会再被本地卡多问一次。
  - 「仅可查看」仍然直接拒绝（优先级最高）。
  - 「自动审查」仍然交给官方审查器，不重复弹卡。
  - 只认识预设、不认识审批策略的旧宿主保持原行为。

## 0.3.26 - 2026-11-20

### Fixed

- **「完全权限」下不再弹浏览器批准卡：** 浏览器工具现在读取官方的权限预设（`permissionPresets`）：
  - **完全权限**：不再询问，直接执行——这正是你选它的意思；
  - **自动审查**：由官方审查器裁决，我们的卡不再重复打扰；
  - **仅可查看**：直接拒绝并说明切到哪个权限后可用，不假装问一下就能过；
  - **工作区内修改 / 未知（含旧版宿主）**：保留自建卡，因为浏览器在「工作区」之外，预设本身管不到。
  - 找不到权限服务时仍然回退到自建卡，并在日志里说一次原因。

## 0.3.25 - 2026-11-20

### Changed

- **变更类工具带上控件名与站点，供官方权限审查判断：** `browser_click` / `browser_type` 现在要求传 `label`（`browser_snapshot` 里的控件名），宿主会校验它确实属于这个 ref——传错会被拒绝，缩写可以接受；`browser_demo_recipes` 的 `list` 会显示流程录制所在的站点，`run` 可带 `site`，不一致会被拒绝。
  - 原因：官方的权限层（含实验性「自动审查」）只能看到工具名和参数。以前它看到的是 `browser_click { ref: 9 }`，无法分辨点的是「导出」还是「删除」；现在看到的是「在 example.com 点击『导出报表』」，才能按你的指令判断是否放行。
  - 行为变化：漏传 `label` 且该控件有名字时，调用会失败并直接告诉你该传什么；无名字的图标控件不受影响。

## 0.3.24 - 2026-11-20

### Added

- **流程里的值可以改、可以撤：** 展开保存的流程后，「可改的值」里每个变量都能
  - **改名字**：直接改显示名，回车/失焦生效；
  - **改默认值**：下次运行默认用新值；
  - **每次问我**：不预填，运行前或对话里现问，适合日期、关键词这类每天不同的值；
  - **改回固定值**：把 `${…}` 换回录制时的原文，变量消失，等于撤销参数化。
  所有改动都进版本历史，仍可「撤销上次修改」。

## 0.3.23 - 2026-11-20

### Fixed

- **设置页开关对齐：** 功能列表里的开关改成与功能标题顶部对齐。浏览器 Agent 这种带多项子设置的条目很长，垂直居中会让开关飘在整块中间。
- **右侧浏览器面板不再压住内容：** 面板主体现在自己滚动（`flex` + `min-height: 0`），步骤再多也不会溢出盖住下面的区块；「演示录制」独立成一段（有分隔线），展开的步骤明细变成带边框、可滚动的小卡片，标签列表也加了边界，层级不再混在一起。

## 0.3.22 - 2026-11-20

### Added

- **参数改成人话（B）：** 保存的流程不再要你起变量名。
  - 名字直接用页面上的标签（「开始日期」），机器标识自动生成，界面上不会再看到 `${from}` 这类东西。
  - 日期字段给日期选择器；运行或对话里都能直接说「上周」「本月」「上季度」或 `2026-11-01`，由本机换算成具体日期，不花 token。
  - 缺值时智能体会用一句人话问（「这次开始日期用哪天？」），不再回一串变量名。
  - 保存流程后自动认出值得可变的值（日期 / 邮箱 / 搜索词），一次问一个「每次问我 / 保持固定」，不用自己翻步骤。
  - 步骤明细改成口语（`在「开始日期」填 2026-11-01`），选择器不再占据列表。
- **流程自动适应（设置 → 智能体增强 → 浏览器 Agent，默认关）：** 打开后，网站改版导致的修复会直接记住，不再逐次询问。只改「怎么找到控件」，只在同一网站内生效，每个流程每天最多 3 次；侧栏仍可「撤销上次修改」。

### Fixed

- **「保存为流程」恢复：** 0.3.20 的改动误删了保存分支，侧栏保存会掉进「运行」并报「流程不存在」。现恢复并补了回归测试。

## 0.3.21 - 2026-11-20

### Added

- **网站改版后流程会自己长回来（流程修复）：** 保存的流程卡住时（控件改名、多了一步弹窗），智能体接着把这件事做完，然后把「这次是怎么找到那个控件的」变成一条修复建议：「第 4 步的控件变了，现在改用「开始日期」。要记住这次的做法吗？」——选「记住」写回流程，「只这一次」保持原样。
  - 只修**定位**，不改**动作**：填的值、步骤顺序都沿用录制时的；密码类字段永远不参与修复，也不会被存进流程。
  - 每次写回都留一个版本（最近 5 个），展开流程可「撤销上次修改」。
  - 智能体也能自己发起：`browser_demo_recipes { action: "heal" }` 记录建议，`accept: true` 才真正写回。
  - 默认手动确认；无人值守的自动适应留到后续版本。

## 0.3.20 - 2026-11-20

### Added

- **流程参数化（D）：** 保存的流程可以把某一步的填写值变成变量（步骤列表里点「设为参数」，例如把日期变成 `${from}`）。旧值自动成为默认值，所以流程照常能跑；侧栏运行时按变量逐个填写，智能体也能在 `browser_demo_recipes` 里传 `vars`（缺值会明确列出还缺哪些变量）。密码类字段不能变成变量。

- **已保存流程可管理：** 点流程名展开步骤明细（编号 + 动作 + 选择器）；「重命名」就地改名（重名会被拒绝）。不做「复制」：步骤不能编辑时，一份一模一样的副本没有用处。
- **重放更耐等、也不再猜同名控件：** 控件晚渲染时最多重试 3 次（每次 600ms），SPA 水合慢一步不再直接判失败；页面上有多个同名控件（多个「删除」）时，先用录制时的选择器判断是哪一个，判断不出来就**停下并说明有几个候选**，绝不按名字点第一个。滚动到控件由 Playwright 的 click 自动完成。


## 0.3.19 - 2026-11-19

### Added

- **已保存流程给智能体用（B1 二期）：** 新增 `browser_demo_recipes` 工具——问「有哪些流程」它列出来，说「跑一下『周报导出』」它按名字匹配（唯一片段即可）并在重放前弹一次批准卡。重放仍走 `replayDemoSteps`：密码等掩码字段停下、报停在第几步与剩余步骤。
- **重放支持下拉框与勾选框：** 录到的 `<select>` 按 label / value 选择，checkbox / radio 按录制时的勾选状态设置；不再整段停下，只有密码类字段仍需要人。

## 0.3.18 - 2026-11-19

### Added

- **演示流程可复用（B1）：** 录完可以「保存为流程」，右侧栏浏览器面板会列出已保存的流程（名称 + 步数），点「运行」直接重放一次，点「删除」显式移除。**智能体在对话里发起的录制也一样**：录完切到侧栏会看到「上次录制：N 步」，可直接命名保存。数据存在 `plugin-data/.../demo-recipes.json`，只保存脱敏后的步骤（密码等仍是 `***`）；重放遇到密码 / 下拉框 / 丢失控件照旧停下并报「停在第几步」。流程跨会话、跨重启复用：单标签流程不再引用录制时的 tab id，多标签流程按页面 URL 重新匹配标签（标签已关就重新打开那一页）；重放前若当前页不是录制起始页，会先回到那一页，找不到控件时错误里带上当前 URL。

### Fixed

- **保存的流程重启后跑不起来：** 步骤里带着录制时的 `tabId`（只在一次浏览器运行内有效），重启后第 1 步就报「tab 1 is no longer open」。现在保存时直接剥离 `tabId`、只留 `tabUrl`，运行期按页面 URL 重新匹配标签；单标签流程完全不碰标签 id，多标签流程找不到标签时用 `tabUrl` 重开那一页。
- **保存的流程在错误的页面上重放：** 录制时页面是在开始录制之前打开的，因此步骤里没有导航；重放会直接在当前页找第一个控件。现在重放前会先回到录制起始页（按 origin + path 判断），找不到控件时错误里带上当前 URL，方便区分「页不对」和「控件变了」。
- **批准弹窗预览偶发缺失：** 以前要求目标 ref 仍在会话注册表里才截图，ref 被清掉就静默没有图；现在只要页面上还带着抓取标记就截。
- **git 夹具测试在满负载下超时：** `skill-install` / `skill-update` 的临时仓库测试放宽到 30s，清理改为重试并容忍加锁目录，避免无关的假红挡住发布。

## 0.3.17 - 2026-11-19

### Added

- **浏览器 Agent · 演示录制支持多标签：** 录制不再只跟随会话绑定的那个标签，专用浏览器里**所有已打开的标签**以及录制期间新开的标签都会被记录，每个步骤带上它发生在哪个标签（`[tab N]`）与该标签的地址，重放时用 `browser_list_tabs` + `browser_follow_tab` 按标签切换。侧栏步骤、复制与「发给智能体」同样带标签信息。
- **浏览器 Agent · 录制角标：** 录制期间每个被录的标签右下角显示「演示录制中 / 完成后回到 Desktop 结束录制」（跟随页面语言），结束后自动消失；角标不拦截点击、不进无障碍树，也不受站点 CSP 影响。
- **浏览器 Agent · 演示一键重放：** `browser_demonstrate` 新增 `replay: true`：你说「我做一遍，然后你来」时，录完立刻由浏览器驱动按 role+name 自己跑一遍，不用先等模型读步骤。跑到不能如实复现的步骤（密码等被掩码的字段、`<select>`、找不到的控件）就停下，报告停在哪一步、还剩哪些，绝不假装跑完。
- **浏览器批准弹窗支持键盘：** 弹窗出现后 `Enter` = 允许本次、`Esc` = 拒绝，焦点环用官方 `--dsw-focus-ring-*`。在输入框里打字时不会被误触发；焦点在某个按钮上时 `Enter` 仍归那个按钮。
- **浏览器批准弹窗可看目标控件：** 批准「点击 / 输入」时，卡片上方显示该控件的小块预览图（按元素裁剪 + 12px 边距，最长边限制，JPEG）。预览只在创建批准时截一次，经单独 RPC 取回，不进 800ms 轮询的快照；批准或拒绝后立即丢弃。
- **浏览器 Agent · SPA 路由也入步骤：** 单页应用用 `pushState` / `replaceState` / `popstate` / hash 换路由时不再漏记，录制里会多出一条 `navigate ->` 步骤（URL 里的 token 参数照旧脱敏）。

### Fixed

- **浏览器批准弹窗看不清：** 弹窗背景写成 `var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-primary))`，而这两个名字主题里都不存在，整条 `background` 被浏览器丢弃，于是弹窗透明地盖在网页上、文字互相叠。现改为官方卡片配方（`--dsw-alias-bg-layer-1` + `--dsw-alias-border-l2` 发丝边 + `--dsw-shadow-lv3` + `--dsw-radius-md`），亮/暗主题都不透明。
- **浏览器批准弹窗不再压住右侧栏：** 弹窗是视口固定元素，右侧栏一展开就被盖住。现在读 `[data-sidebar-right-open]` 的实际宽度，把卡片整体左移（并给自己留 320px），侧栏全屏也不会把卡片挤出屏幕。
- **客户端样式里的无效设计 token：** 同一类问题在别处还有 23 个不存在的 token 名（`--dsw-alias-text-primary`、`--dsw-alias-border-primary`、`--dsw-font-sm-14`、`--dsw-radius-s` 等），对应声明全部静默失效（边框、字号、圆角因此丢过）。已全部换成主题真实 token，并加 `tests/client-design-tokens.test.ts`：CSS 里出现主题未定义的 token 即失败。

## 0.3.16 - 2026-11-19

### Added

- **浏览器 Agent · 演示录制：** 新增 `browser_demonstrate`（设置 → 功能 → 浏览器 Agent → **演示录制**，默认关）。两个入口：右侧栏浏览器面板的「开始演示 / 结束并查看步骤」，或智能体在对话里发起（走人工卡片，普通说「我演示给你看」即可）。记录点击 / 填写 / 回车 / 跳转，密码 / OTP / token 字段只记 `***`。步骤实时经 `exposeBinding` 回到 Host，页面跳转不会丢；点进输入框再输入不会多出多余步骤。
- **浏览器 Agent · 步骤回填：** 录完后面板提供「复制步骤」与「发给智能体」——后者把步骤作为引用插入当前会话输入框，确认发送即可让模型按步骤重放，不用手动复制粘贴。
- **浏览器 Agent · 录制状态：** 侧栏实时显示「正在录制演示」；智能体发起时指向人工卡片，用户自己发起时给出「结束并查看步骤」。

## 0.3.15 - 2026-11-18

### Fixed

- **浏览器 Agent · 调试采集：** 关掉「调试与页面模拟」开关会真正停止采集并丢弃缓冲（原先只是拒绝工具调用，监听器仍在写入）；采集改读当前缓冲，重新打开不会重复挂载。
- **浏览器 Agent · 采集范围：** `browser_network` / `browser_console` 默认只读会话绑定标签，多标签调试不再混页；`allTabs: true` 读全量，被过滤的条数会在回复里说明。
- **浏览器 Agent · 快照顺序：** 控件（按钮 / 输入框）排在链接前面，链接密集页不会再读成「全是链接」。

### Changed

- **宿主依赖对齐 Desktop `0.2.2-rc.5`：** `devDependencies` 钉 `0.2.2-rc.5`（构建与测试基准），`peerDependencies` 放宽为 `>=0.2.2-rc.2 <0.3.0-0`，于是还停在 rc.2 的 Desktop 也能加载。rc.2→rc.5 的源码改动只落在官方内部包（`ui-sidebar` 新增 `sidebar.session.action`、`ui-workspace` 新增 `workspace.picker`、`ui-primitives` 新增图标、`dsh-web` 增加 `llmProvider` 选项、`dsh-llm` 增加 `CONTENT_REFUSED` 错误码），对我们用到的槽位与类型均为新增。
- **浏览器 Agent · 闲置标签：** 关闭时间由固定 10 分钟改为可选 **10 / 30 / 60 分钟 / 不自动关闭**；0.3.14 的布尔配置自动映射（`true` → 10 分钟，`false` → 不自动关闭）。
- **浏览器 Agent · 开关命名：** 「调试工具」改为「**调试与页面模拟**」，说明里写清它同时管网络/控制台读取与深色模式、视口模拟。

## 0.3.14 - 2026-11-18

### Added

- **浏览器 Agent · 调试工具：** `browser_network` / `browser_console` / `browser_emulate`，由设置 → 功能 → 浏览器 Agent → **调试工具**（`browserAgentDebugTools`，默认关）统一开关。只记 URL / 状态码 / 耗时 / 失败原因 / console 文本与位置，**不读请求头、Cookie、响应体**；URL 中疑似密钥的 query（`token` / `code` / `sig` / `session` 等）与 console 文本里的 URL 一律替换为 `***`；环形缓冲 300 条，驱动销毁即清空。
- **浏览器 Agent · 只读标签：** 侧栏标签行新增「只读」按钮（`browserAgentSetTabReadOnly`）。开启后 `browser_click` / `browser_type` / 同标签 `browser_navigate` 直接以 `tab_read_only` 失败并不再弹批准框，读工具、滚动、`newTab: true` 不受限。
- **浏览器 Agent · 闲置标签回收：** 设置 → **自动关闭闲置标签**（`browserAgentIdleClose`，默认开）。约 10 分钟未使用的标签自动关闭；会话绑定标签、当前页、最后一个标签永不关闭；关闭时同步解绑会话并丢弃该会话记忆。
- **浏览器 Agent · 诊断：** `browser_status` 与侧栏给出 `diagnosis` + `next:`（功能未开 / 未启动 / WebKit 引擎缺失 / 本机无可用浏览器 / profile 被占用 / 其它启动失败），可用性探针每会话只探一次，不随侧栏轮询 spawn `where` / `which`。
- **浏览器 Agent · 快照自检行：** `browser_snapshot` 回显 `emulation:`（当前模拟状态）与 `harvest:`（页面侧可交互元素 / 控件 / 锚点计数）。

### Fixed

- **浏览器 Agent · 标签与 ref：** tabId 由 `TabRegistry` 单调分配、关闭不回收；ref 全局唯一，驱动与会话层均按 tab 存。切走再切回原标签可直接点击、无需重拍快照；用别的标签的 ref 会指名所属标签（`ref 9 belongs to tab 2`），不再有静默点中同号元素的风险；关闭标签或删除会话时对应记忆一并丢弃。
- **浏览器 Agent · 人工介入卡片：** `browser_ask_user` 的普通请求（关标签、开开关…）不再套用「登录 / 验证码 / 二次验证」文案，改为只显示该请求本身与「已完成，继续」；登录墙仍用原登录文案。
- **浏览器 Agent · console 脱敏：** 修复只给 network 打码、console 文本明文泄露 token 的问题（Chrome 的 `Failed to load resource` 会把请求 URL 写进消息）。
- **浏览器 Agent · 快照预算：** 链接密集页不再把搜索框 / 按钮挤出 80 条预算；proximity 补 href 的控件不再被当作链接排序。
- **启动开销：** `playwright-core` 改为按需动态加载，插件入口导入 609 ms → 213 ms（功能关闭的用户不再付这笔钱）。

### Changed

- **浏览器 Agent · 状态文案：** `browser_status` 清掉 MV3 时代的 `bridge:` / `extension:` 说法，改为 `browser:` / `driver:`。

### Docs

- README 中英文钉 `0.3.14`。

## 0.3.13 - 2026-11-14

### Removed

- **插件自更新：** 去掉「关于」页检查/应用更新（`checkUpdate` / `applyUpdate`、`src/host/update`）。改用官方 Desktop 插件更新。

### Fixed

- **网页聊天 · 他人分享导入：** 公开分享常用 `message_id` / `parent_id`（未必有裸 `id`）；补齐解析，并对孤儿 parent / 重复 id 回退线性导入，避免「解析预览正常、转到工作区报对话无效」。
- **网页聊天 · wire：** `ImportWebChatHistory` / `ResolveWebChatShareLink` 的 transcript schema 补上 `messages` / `currentMessageId`，修复富 fragments 触发的 boundary validation 失败。
- **网页聊天 · 当前对话：** guest 拉取 `history_messages` 时带上 `localStorage.userToken` Bearer（仅 cookie 不够）；失败时不再静默回退 DOM 抓取（否则无思考过程），并引导改用分享链接。
- **网页聊天 · 客户端解析：** `share-link` 校验改用 `TextEncoder` 计字节，修复浏览器侧 `Buffer is not defined`（导入当前对话在 client 解析 history）。

### Changed

- **网页聊天 · 单段保真：** 分享链接 / `history_messages` 的 fragments（思考、联网搜索、打开网页、阅读链接）按官方 `dsh-deepseek-chat-import` 映射写入 Session 种子；预览仍只显示提问/回答正文。公开 `share/content` **可以**含 `THINK`，但以该次 payload 为准；全量 `deepseek_data-*.zip` 继续让位官方实验插件。架构说明见 `docs/architecture/web-chat-bridge.md`。
- **网页聊天 · 文案：** 选择器与「导入当前对话」对齐为「导入分享链接」+「导入」；明确支持任意账号公开分享。

### Docs

- README 中英文钉到 `0.3.13`。

## 0.3.12 - 2026-11-12

### Added

- **浏览器 Agent · 多标签：** `browser_navigate({ newTab: true })`；右侧栏标签列表切换（`browserAgentSelectTab`）。
- **连接器（MCP）：** 列表/详情显示运行状态；详情「重启连接」「探测」（官方 `connectionStatusOf` / `probeServer`）；已连通时探测读现活实例，避免 ModelScope 等过期 URL 二次握手误报。

### Fixed

- **浏览器 Agent：** 工具结果 `tabId` 跟随当前页（不再写死 `1`）；缺 Playwright WebKit 时侧栏提示可复制的 `npx playwright install webkit`；登录墙面板改为 `alertdialog` 并聚焦「我已完成」。
- **划词引用：** 不再挂对话正文双入口（让位官方聊天引用）；开关仅控制预览 / 编辑器 / 终端。
- **暂停后续：** 去掉原生 `title`，只保留产品 Tooltip，避免悬停双提示；文案与官方 Stop 区分。
- **Auto 未配置：** 即时 / 思考 / 专业均未设置或不可用时，不再落到空模型再报模糊失败；会话 `prepareCall`、优化 / 建议下一条、上下文压缩（含跟随会话 + Auto）统一抛出 `AUTO_ROUTE_UNCONFIGURED`，并提示到 **设置 → 智能体增强 → 模型与路由** 配置档位。
- **Auto 档位回退：** 首选档模型不可用时，继续尝试其它已映射档（如 Instant→flash 挂了仍可用 Thinking），而不是直接报未配置。
- **网页聊天 → 工作区：** 导入前若工作区目录缺失则自动 `mkdir`（与官方建会话一致）；仅当路径不可建/不是目录时才报 `missing-cwd`。聊天写入会话日志，不往工作区文件夹落文件，空目录属正常。
- **网页聊天 · 当前对话样式：** 「当前对话」优先走登录态 `history_messages`（与分享链接同套 fragments Markdown）；失败时 DOM 抓取改为 HTML→Markdown，不再把整段回答压成一行纯文本。
- **连接器反馈：** 探测/重启等结果改用浮动 Toast，不再顶开整页布局。
- **发布校验（Windows）：** `scripts/verify-package.mjs` 在 `npm_execpath` 为 `pnpm.exe` 时直接执行，不再 `node pnpm.exe`（Node 会报未知扩展名）。

### Changed

- **DSH Desktop `0.2.2-rc.2`：** peer/dev `@deepseek-ai/dsh-*` 升至 `0.2.2-rc.2`；`engines.dsh` 改为 `>=0.2.2-rc.2 <0.3.0-0`。
- **网页聊天导入：** 受保护 system head / assistant 步改为 `session.append([...])` 批量追加；seed 录制器同步支持单事件与批量 overload。
- **划词引用浮层：** `placeQuoteChip` 按官方 Menu 口径，在 WebKit 下把视觉原点 client 坐标换算到 layout 原点，避免缩放/平移后 `position: fixed` 错位。
- **Auto 哨兵：** `LlmError` 代码改为内置 `UNSUPPORTED_OPTION`（官方已移除自定义 `AUTO_SENTINEL`）。
- **测试夹具：** `SessionSnapshot` 补齐 `historyWasPartial` / `historyLoadStatus`（聊天上滑自动加载历史相关字段）。
- **浏览器 Agent：** 不做官方侧栏 URL 镜像 / 窗口置顶按钮（沙箱与登录态不共用，实用价值低）。

### Docs

- README 中英文钉到 `0.3.12`。

## 0.3.11 - 2026-11-11

### Added

- **浏览器 Agent · 平台菜单：** Mac 提供 `auto` / `chrome` / `safari`（不再提供 Edge）；Windows 仍为 `auto` / `chrome` / `edge`。旧配置跨平台自动映射（Mac 上 `edge`→`safari`，Windows 上 `safari`→`edge`）。
- **浏览器 Agent · Safari：** Mac 锁定 / Auto 优先走 Playwright **WebKit**（Safari 引擎专用窗口；Playwright 无法驱动 Safari.app 本体）。需本机有 Safari，且已安装 `npx playwright install webkit`。
- **更新探测 · Mac CLI：** `probeDsh` / 自动更新会尝试 App 包内 `…/DeepSeek Harness.app/…/runtime/cli/bin/dsh`、`~/Applications/…`、`DSH_CLI`，不再只依赖 PATH 上的裸 `dsh`。
- **Mac 开发脚本：** `scripts/mac-desktop-link.sh`（退出 Desktop → `desktop:link`）。

### Changed

- **浏览器 Agent · Auto 顺序：** Mac `webkit`→`chrome`；Windows 仍 `msedge`→`chrome`。Auto 按通道隔离 profile（`profile-auto-webkit` / `profile-auto-chrome` / …），避免 Chromium 与 WebKit 共用 user-data。
- **浏览器路径：** Mac 候选含 `/Applications` 与 `~/Applications`（Chrome / Canary / Chromium；Safari）。

### Fixed

- **浏览器 Agent · Auto 开/关循环：** Auto 回退到 Chrome 后，每轮 Agent 工具仍强制要求第一通道 WebKit，导致反复拆窗重开。现接受偏好允许的任一已启动通道，并在成功回退后保持粘性。
- **构建：** `tsconfig.build.json` 排除 `src/**/*.test.ts(x)`，测试文件不再进入声明产物。
- **跨平台路径：** Mac App / dsh CLI 候选路径改用 `path.posix.join`，避免在 Windows 上跑 Darwin 单测时被改成 `\`。

### Docs

- README 中英文钉到 `0.3.11`；AGENTS：浏览器平台差异、Safari/WebKit 边界、Mac 开发联调说明。

## 0.3.10 - 2026-11-09

### Added

- **网页聊天（webChatBridge）：** 左栏内嵌 `chat.deepseek.com`；「转到工作区」支持当前对话 / 分享链接 → 预览 → 在所选工作区新建带标题会话（可新建工作区）；登录态本地快照；导入写入 v4 受保护 `system/message` 头，避免重开报错。

### Docs

- README 中英文钉到 `0.3.10`；补充网页聊天入口与转到工作区配图。

## 0.3.9 - 2026-11-09

### Changed

- **浏览器 Agent 驱动：** 关键路径改为 **Playwright-core 持久化 Context**（独立 `user-data-dir` + 显式 Chrome/Edge）。MV3 扩展桥退役，源码归档 `extensions/chrome-legacy/`（不进发布包）。
- **浏览器 Agent 交互：** 去掉「启动浏览器 Agent」弹框；对话 `browser_*` / Alt+点击自动启动。设置或侧栏切换 Chrome/Edge 立刻同步（已运行则硬切）；右侧栏可选手动启动与看状态。
- **浏览器 Agent 设置：** 仅保留功能开关 + `browserAgentBrowser`（`auto` / `chrome` / `edge`）。变更批准只走弹框；去掉单独批准级别与信任源白名单设置项。

### Added

- **浏览器 Agent（v1）：** `browser_*` 工具集、变更批准弹框、登录墙「我已完成」、会话↔tab / Follow·Stay、Alt+点击链接、页引用、system-prompt 引导；会话删除内存 cleaner `browser-agent`。
- **浏览器 Agent 切换：** 分槽 profile；Windows 孤儿进程杀除（命令行斜杠归一化）；`browserAgentSetBrowser` live 同步；工具打开前 `alignToPreference`。

### Docs

- README 中英文钉到 `0.3.9`；路线图与架构说明与 Playwright 路径对齐。

## 0.3.8 - 2026-11-08

### Added

- **运行提醒：** 长跑结束、等待批准/提问/计划审阅或会话出错时拉回注意力；默认级别「失焦时」（覆盖双屏 / 同屏其他应用）；可选「仅后台」「总是」；失焦时经 Host 走 Electron / Windows 通知中心（AUMID 归在 DeepSeek Harness，不再显示为 PowerShell；不再依赖页面 Web Notification），不可用则回焦后 Toast；设置项 `runAlertsEnabled` + `runAlertsLevel`。

### Docs

- README 中英文钉到 `0.3.8`。

## 0.3.7 - 2026-11-08

### Added

- **技能安装进度：** GitHub 安装显示阶段（解析 / 下载 / 解压 / 克隆 / 写入）与可选字节进度，可取消。
- **技能安装目标：** 添加面板可选用户/项目 × `.agents/skills` 或 `.dsh/skills`（默认用户 `.agents`）。

### Fixed

- **skills-manager 原路径：** 覆盖安装不再先 purge 再跳过；junction 只 unlink，避免清空 central / 丢失 `source_ref`。
- **安装报「没有权限」：** 受保护路径静默跳过；可行动错误详情不再被笼统权限文案吞掉。
- 占用路径（EPERM/EIO）与网络/代理失败的提示更准确；安装临时目录不再污染技能列表。

### Docs

- README 中英文钉到 `0.3.7`；技能安装目标说明同步。

## 0.3.6 - 2026-11-07

### Added

- **软暂停：** 最新用户气泡工具栏暂停/恢复（‖）；Host `agent/pre-step` 门闸挡住下一步模型调用以节省后续 token；官方 Stop 仍硬中断并清门闸。设置项 `softPauseEnabled`（默认开）。
- **技能：** 左侧栏一级入口（`sidebar.panellist` + `main`，chrome 对齐官方插件页：列表 · 添加对话框 · 详情）；GitHub/`owner/repo` 或 Zip 安装到 `~/.agents/skills`；GitHub 可检测更新；安装后用官方 `/` 调用。设置项 `instructionsSkillsEnabled`（默认开）。
- **连接器（MCP）：** 左侧栏一级入口（与技能同套 Plugins 页 chrome）；`mcp.json` 添加 Stdio/Remote，列表 `Switch`，详情看工具；经官方 `dsh-mcp-client` 挂载。设置项 `mcpConnectorsEnabled`（默认开）。

### Changed

- 技能 / 连接器管理壳改为对齐 `dsh-client-ui-plugin-manager`（去掉 SegmentedControl 管理壳；添加走官方 `Modal`）。

### Removed

- **停止后继续执行：** 硬停后再发续跑文案不省 token，且无法替换官方发送/停止主按钮；已拆除（由步间软暂停替代续跑路径）。

### Docs

- README 中英文补技能/连接器左侧栏与软暂停工具栏截图；功能表与边界说明同步十二开关（含 `mcpConnectors`）。
- README 中英文钉到 `0.3.6`。

## 0.3.5 - 2026-11-06

### Added

- **划词引用：** 对话正文（已落定）、官方文件预览、Monaco 编辑器、侧栏终端划词后可点「引用文本」，写入输入框原子引用块（`insertQuote`）；不调用模型；设置中有独立 `quoteEnabled` 开关。
- **模型账单开关：** `usageEnabled` 控制输入区 Token 用量入口与右侧栏账单（设置 → 模型上的分账号余额不受影响）。
- **工作区文件编辑：** 官方预览工具栏「编辑」→ Monaco（高亮 / 搜索 / `Ctrl+S` / 停顿自动保存）；默认可回官方预览打开。
- **附加目录：** 右侧指南胶囊挂本地文件夹（样式对齐「工作区文件」），浏览后走官方预览 / 编辑；不扩大 Agent 沙箱。
- **删除会话：** 侧栏会话 ⋯ 永久删除，并清理该会话插件本地数据。

### Changed

- **设置页：** 拆成「功能 / 模型与路由 / 关于」下划线页签；功能按对话增强与工作区与会话分组。
- **规则：** 用户可见能力必须在「功能」页有开关，禁止孤儿功能（见 `AGENTS.md` / `.cursor/rules/no-orphan-features.mdc`）；`MODULES` 现含 9 项。

### Fixed

- 划词引用注册改为局部 `inject(['uiConversation'])`，避免未注入服务抛错拖垮文件编辑 / 附加目录挂载。
- 引用浮钮提高层级并 portal 到 `body`，避免悬停时被预览 / 编辑器文字盖住。

### Docs

- README 中英文同步划词引用、工作区编辑 / 附加目录、会话删除与设置页结构；补截图与 `docs/images/thumbs/` 方裁预览；界面一览「类别 / 说明 / 预览」表点击打开原图。
- README 中英文钉到 `0.3.5`。

## 0.3.4 - 2026-11-06

### Fixed

- **压缩上下文：** 侧栏按钮改为直连官方 `ctx.compaction.compactNow`（与聊天 `/compact` 同路径）；Auto 会话下恢复对 `purpose=compaction` 的 `llm.stream` 哨兵改写，避免「压缩未完成，会话可能未变化」。

### Docs

- README 中英文钉到 `0.3.4`。

## 0.3.3 - 2026-11-06

### Fixed

- **设置写入：** 优化 / 预测 / Auto 档位改为原子 `mutate`；按 Typert 三参签名传数字 `revision`；修订冲突时 `describe` 后重试一次，避免 Desktop 0.2.2「设置未保存，请重试。」
- **设置可用性：** 启动不再硬注入 `remote.settings`（避免拖慢账号页）；设置页按需懒注入；插件未启用时给出明确提示。
- **优化按钮悬停：** Tooltip 改为 `portal` + `side=top`，避免部分会话窗口悬停时整窗抖动。

### Changed

- **0.2.2 兼容：** 模型座次与 turn 边界改走 `agent.model.current()` / `agents.turnBoundaryOf`；Auto 仍以哨兵占座，仅在每步 `prepareCall` 映射到 Instant/Thinking/Pro（不 `select` 掉 Auto）。
- **本地开发安装：** `desktop:link` 改为 pack→解压到 profile 内再 `file:`，避免 Windows Junction 暴露仓库 `node_modules` 导致插件一直「已关闭」；profile 不再二次 `insert` enhancer（由包内 `cordis.patch.yml` 负责）。

### Docs

- README 中英文钉到 `0.3.3`。

## 0.3.2 - 2026-11-05

### Fixed

- **检查点预览：** RPC `request` / `preview` 允许可选 `atSeq`，时间线按检查点打开时不再因 `strictObject` 拒参而直接「恢复未完成」。
- **投影恢复：** 改为 cut-first（先写投影 cut、再恢复已跟踪文件）；维护态下按 Session **id** 判定，避免对象身份抖动误报 `session-changed`；跨轮合并已跟踪文本文件（含已删除路径）并正确还原。
- **Auto 切模：** 为 `agent-enhancer/auto` 哨兵补上 `context.contextWindow`，避免 Desktop `0.2.2` compaction-basic 报 `no context capacity for agent-enhancer/auto` 而无法选中 Auto。

### Changed

- **轮/步分账：** 不再覆写 Host `sessionStats` 的 turns/steps（官方 ActivityPill / 统计页保留完整日志口径）；检查点时间线 lead 改为「当前可见对话」，并注明与底部官方统计可能不一致。
- **检查点入口：** 主路径为消息旁时间线图标与右侧栏；会话统计标题行仅作可选 DOM 捷径（探测失败静默）。

### Docs

- README 中英文钉到 `0.3.2`，并按投影截断 / cut-first 口径更新回退说明。

## 0.3.1 - 2026-11-04

### Changed

- 兼容 **DSH Desktop `0.2.2-rc.1`**：peer/dev 依赖升至 `0.2.2-rc.1`，Cordis `4.1.0`；`engines.dsh` 改为 `>=0.2.2-rc.1 <0.3.0-0`。
- 适配 Cordis 4.1 `internal/update(resolvedConfig, next)`；composer `InputActions.insertQuote`；投影 `stateOf` 的 `unknown` 返回类型与用量 `purpose` 扩展点。

## 0.3.0 - 2026-11-04

### Added

- **模型账单**：会话旁 Token 用量入口；右侧栏汇总输入 / 输出 / 缓存读、热力、功能占比、按模型与调用记录；按官方价估算「约 ¥」（非发票）；支持今天 / 7 天 / 30 天 / 全部。
- **分账号余额**：**设置 → 模型** 中 DeepSeek 账号（Platform 钱包）与 API Key（`/user/balance`）分别显示余额，两位小数，可点击刷新。
- **上下文明细**：占用环与右侧栏明细；系统提示 / 工具 / 消息拆分；一键官方 `/compact`；中英文本地化。
- **Auto 路由**：主会话与优化 / 预测 / 压缩可选 Auto；Instant / Thinking / Pro 档位映射；默认中英双语启发式，可选小模型分类（失败回退启发式）。
- 设置页 **插件更新**：npm 安装可检查并更新；链接安装仅说明；registry 依次尝试 npm / jsDelivr / npmmirror。

### Changed

- README 按「写提示 / 回退 / 用量与成本 / 上下文 / 模型路由」归类功能与截图，中英文同步。

## 0.2.0 - 2026-11-03

### Changed

- **重命名**：包名 `dsh-composer-enhancer` → `dsh-agent-enhancer`；插件 ID `composer-enhancer` → `agent-enhancer`；展示名「Composer 增强 / Composer Enhance」→「智能体增强 / Agent Enhance」。
- 请卸载旧包后再安装新包；检查点目录会从旧 `plugin-data` 路径自动迁移；会话中的旧 rollback/undo 标记仍可识别。
- GitHub 仓库请同步重命名为 `dsh-agent-enhancer`；awesome-dsh-plugin / npm 市场需按新包名更新条目。

## 0.1.6 - 2026-11-03

### Added

- 对话恢复后可通过 Composer **+** / `/` 指令菜单执行 **撤销恢复**（仅存在可撤销 tip 时显示），撤回最近一次恢复标记并还原恢复前的预览内容。
- 支持仅对话或对话 + 已跟踪文件的恢复范围；补充中英文文档与界面截图。

### Fixed

- 撤销恢复含工具调用的回合时补写 `tool/call`，避免会话日志在重新加载时因 V4 格式校验失败（`not-started error requires an object`）。
- 撤销后同步 idle `lastTurn` 并校正客户端 turn 映射，避免紧接着发送的新消息把刚恢复的回复挤掉或折叠。

## 0.1.5 - 2026-10-31

### Fixed

- 区分 npm 与目录链接安装的卸载流程；禁止对链接仓库直接执行 `plugin remove` / `pnpm remove`，并提供经过一次性克隆验证的安全卸载步骤，避免删除源码和 Git 元数据。

## 0.1.4 - 2026-10-31

### Fixed

- 优化与预测的系统提示词明确保持用户到 Agent 的人称视角：优化稿仍是用户请求，预测仅是下一条用户提示词，不颠倒说话者或生成助手回答。
- 历史搜索、预测与提示浮层改为跟随 Composer 内容宽度，在窗口和布局宽窄变化时保持左右对齐，不再使用固定或视口宽度。

## 0.1.3 - 2026-10-31

### Fixed

- 按 DSH 官方依赖模型，将需要与宿主共享实例的 DSH 包和 React 同时声明在 `peerDependencies` 与 `devDependencies`，目录链接安装时优先使用宿主运行时，避免重复 `Session` 类导致模型调用失败。
- 新增运行时依赖清单合同测试，保证 Git 源码、目录开发安装和 npm 发布共用一致的共享依赖声明。
- 补充 npm 发布元数据与目录开发安装文档。

## 0.1.2 - 2026-10-30

### Changed

- 提示词优化按草稿清晰度自适应：模糊草稿补全执行信息，明确草稿保持克制；允许通用执行建议但不虚构硬约束。
- 优化与撤销入口使用官方 ghost 图标按钮，常态透明并保留 hover/focus 反馈。
- 历史搜索优先使用 Alt+R，并在可用环境保留 Ctrl+R 兼容；根因是 Ctrl+R 在到达 DOM 前被 Desktop 拦截。覆盖浮层查询、Enter 采纳不发送、Esc 恢复和卸载清理回归验证。

## 0.1.1 - 2026-10-30

### Changed

- 整稿优化通过稳定引用占位符保留 chips / 引用及顺序，仅改写其他文字；撤销同样恢复原始引用结构。
- 优化与撤销按钮改为原生风格图标，设置页整理为历史、优化、预测三行及独立隐私说明。
- 优化与草稿恢复失败统一使用 `MODEL_UNAVAILABLE`、`MODEL_FAILED`、`INVALID_OUTPUT`、`SESSION_CHANGED`、`ROLLBACK_FAILED` 五种稳定脱敏分类和对应本地化提示。
- 官方 DSH 运行依赖升级到 `0.2.1-rc.5`，兼容范围明确收窄为 `>=0.2.1-rc.5 <0.3.0-0`；真实 rc.3 启动失败，不再声明支持。

### Fixed

- 跨 chip 选区禁止局部优化，保留草稿并提示调整选区或优化整稿，避免破坏引用结构。
- 结构化草稿的优化缓存、编辑失效和撤销增加引用一致性保护。
- 修正 chip 展开文本与官方编辑器 detect 坐标混用，以及写回时重读 DOM 导致的优化/撤销失败。
- 回滚写入失败使用 `ROLLBACK_FAILED` 明确提示并禁用重试，避免部分优化稿被误报为已恢复或可普通重试。

## 0.1.0 - 2026-10-29

### Added

- 当前已加载会话的提示词历史：首末行导航、原草稿与光标往返、Esc 恢复、Ctrl+R 搜索及采纳不发送。
- 整稿或选区提示词优化、撤销、当前会话运行时缓存、编辑失效及异步草稿/会话保护。
- 回复后的单条下一条提示词预测、Tab 填入不发送及过期预测取消。
- 历史、优化、预测三个独立模块开关，以及不自动停用任何插件的第三方共存提示。
- Host 会话事件请求审计；无提示词内容或采纳率遥测。
- Desktop 初始发布包、安装与隐私文档。
