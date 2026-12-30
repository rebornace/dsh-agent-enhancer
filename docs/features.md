# 功能详解

[English](./features.en.md) | 简体中文

> 本文是 [README](../README.md) 的完整功能说明。浏览器控制、远程控制、网页聊天与安装开发分别见 [浏览器控制](./browser-control.md)、[远程控制](./remote-control.md)、[网页聊天](./web-chat.md)、[开发与安装](./development.md)。

所有能力嵌在 DeepSeek Harness Desktop 的官方会话与设置中，可在 **设置 → 智能体增强** 逐项开启或关闭。语言跟随 Desktop（`zh` / `en`）。

## 写提示

- `Alt+R` 搜索输入历史（`↑↓` 翻看仍交给官方）。
- 右侧 **优化** 可改写当前输入，支持撤销。
- 回复结束后，「建议下一条」出现在输入框占位提示里，按 `Tab` 采纳。建议过长时会换行，输入框跟着长高。输入后再删空，这条建议会重新出现。
- 在预览 / 编辑器 / 终端中划词后选择 **引用文本**；对话正文使用官方划词引用。
- **边界：** 划词引用不调用模型；流式回复与 HTML / PDF / Excel 预览暂不支持划词。覆盖预览、编辑器、终端，不替换官方对话划词。

预览：

<a href="./images/prompt-history.png"><img src="./images/thumbs/prompt-history.png" alt="输入历史" width="56" height="56" /></a>
<a href="./images/optimize-and-predict.png"><img src="./images/thumbs/optimize-and-predict.png" alt="优化与建议" width="56" height="56" /></a>
<a href="./images/select-to-quote.png"><img src="./images/thumbs/select-to-quote.png" alt="划词引用" width="56" height="56" /></a>

## 运行进度

默认开启。关闭后，进度条和暂停一起消失。

- 任务进行时，在输入框上方显示当前步骤与用时，并可点 **暂停后续**。
- 暂停后说明后续模型调用已停住；当前回复与已发出的工具仍会跑完。按钮变为 **继续**。
- 暂停只拦住**之后尚未发生**的模型调用；官方「停止」仍是硬中断。
- 子代理还在跑时，即使本回合已结束，进度条仍会留下，以便停住下一步。

## 运行通知

- 任务结束、等待批准或出错时提醒你。
- 默认 **失焦时** 通知（双屏或切到其他应用也会提醒），可选仅后台或总是；失焦走系统通知，回到应用后可补提示。
- 点击通知会打开对应会话。
- **Mac：** 由 Desktop 窗口发出系统通知（插件宿主进程加载不了 Electron `Notification`）。首次可能询问是否允许通知；若在系统设置里关掉，则改回窗口后的提示条。通知上的允许 / 拒绝 / 短答仍只在 Windows 上。
- **Windows：** 待批准通知可直接「允许一次 / 拒绝」；待回答支持短答（Electron 支持时）。

## 清晰审批

默认开启。

- 使用官方同款审批卡样式 + 双语可读摘要（命令 / 路径 / 网址），原始参数默认折叠。
- 操作：**允许一次 / 此次对话都允许 / 拒绝**；`Enter` 允许一次，`Esc` 拒绝；超时回退官方卡。
- 审批属于**后台会话**时，同一张 composer 审批卡会接管当前会话的输入区，标题栏注明「来自会话：…」并带「打开会话」；打开来源会话后卡片迁移到那边，不会重复；当前会话已有自己的提问 / 审批时不会覆盖。
- 与远程控制同时开启时，桌面与 IM 共用同一次审批，先到先得。
- 浏览器变更有独立的同款审批卡（带目标缩略图，等待 15 分钟），见 [浏览器控制](./browser-control.md#审批与安全)。

## 检查点恢复

- 在消息气泡或时间线选择 **恢复到这里**（可选一并恢复已跟踪文本文件）→ 预览 → 确认。会话里同时只有一个恢复点；再恢复另一轮会替换它，已被撤回的更早一轮也可以直接恢复。预览列出将撤回的用户与助手对话，以及已跟踪文件；运行时注入、空回复、工具和系统记录只计条数。时间线日期跟该回合开始时的记录走，补上的无文件回合也一样。
- 使用 **+** 或 `/` 选择 **撤销恢复**。一次撤销即结束恢复，对话回到恢复前。恢复之后新做的回合及其文件会保留。文件冲突时仍可只撤销对话。
- **边界：** 只覆盖对话与已跟踪文本文件；不恢复进程、终端、未跟踪文件或二进制文件。

预览：

<a href="./images/checkpoint-timeline-entry.png"><img src="./images/thumbs/checkpoint-timeline-entry.png" alt="检查点时间线" width="56" height="56" /></a>
<a href="./images/rollback-entry.png"><img src="./images/thumbs/rollback-entry.png" alt="恢复入口" width="56" height="56" /></a>
<a href="./images/rollback-preview.png"><img src="./images/thumbs/rollback-preview.png" alt="恢复预览" width="56" height="56" /></a>
<a href="./images/undo-restore.png"><img src="./images/thumbs/undo-restore.png" alt="撤销恢复" width="56" height="56" /></a>

## 工作区、文件编辑、技能与会话管理

- **文件编辑：** 预览 **编辑**（Monaco：行号、文件内查找、复制、换行，语言名与官方预览一致）。打开文件编辑后，工作区有多个文件夹时，**工作区文件** 会把每个文件夹列成同一棵树里的并列根目录，会话目录在前；文件预览旁的目录树也一样。搜索仍覆盖会话目录。添加或移除文件夹仍在侧栏 **编辑工作区**。保存仍受当前会话权限约束；空白会话尚未开始第一轮时也可以保存。
- **技能：** 左侧栏一级入口（位于「插件」下方，对齐官方插件页：列表 / 添加对话框 / 详情）；可从 GitHub 或 Zip 安装到 `~/.agents/skills`、`~/.dsh/skills` 或项目对应目录，用 `/` 调用。
- **MCP 连接器：** 不在本插件内，请使用 Desktop **插件 → 连接器**。
- **移动到工作区：** 会话 ⋯ → **移动到工作区** 只接受未运行的会话（可先从内存卸下）；运行中或打不开的会话需先关闭。真搬家：历史与 Session ID 不变，会话改跟目标工作区的环境，之后工具在新工作区目录及其附加目录执行。
- **删除会话：** 不可恢复；空闲会话即使仍开着也可以删。会删除该会话及其子会话 / 侧边对话，并清理本插件为这些会话保存的数据。

预览：

<a href="./images/skills-mcp-left-nav.png"><img src="./images/thumbs/skills-mcp-left-nav.png" alt="技能" width="56" height="56" /></a>
<a href="./images/file-edit-toolbar.png"><img src="./images/thumbs/file-edit-toolbar.png" alt="文件编辑" width="56" height="56" /></a>
<a href="./images/session-move.png"><img src="./images/thumbs/session-move.png" alt="移动到工作区" width="56" height="56" /></a>
<a href="./images/session-delete.png"><img src="./images/thumbs/session-delete.png" alt="删除会话" width="56" height="56" /></a>

## Token 用量、上下文与 Auto 路由

- **Token 用量：** 输入区入口 → 用量汇总；**设置 → 模型** 查看账号余额。账单单据与上下文在本地汇总；余额使用 Desktop 已保存凭据，插件不携带密钥；「约 ¥」不是发票。
- **上下文占用：** 点输入区下方的占用环，打开官方系统 / 工具 / 消息卡片。点分类行后，右侧栏用完整显示区域连续展示占用报告和条目列表：上下文大小、已用 token、窗口余量、占用环形图、各类占用，以及按系统提示词、工具定义、对话消息列出的条目。可筛选和搜索；点开一条后在侧栏阅读全文。窗口将满时提示剩余空间，并可压缩上下文。会话已经压缩过时，侧栏有 **压缩摘要**，点开后查看完整摘要。压缩上下文用图标，悬停可看说明。占用数值为估算。
- **Auto 路由：** 在模型列表选择 **Auto**；在设置中映射 Instant / Thinking / Pro。

预览：

<a href="./images/token-usage-meter.png"><img src="./images/thumbs/token-usage-meter.png" alt="Token 用量" width="56" height="56" /></a>
<a href="./images/model-bill.png"><img src="./images/thumbs/model-bill.png" alt="用量汇总" width="56" height="56" /></a>
<a href="./images/provider-balance.png"><img src="./images/thumbs/provider-balance.png" alt="账号余额" width="56" height="56" /></a>
<a href="./images/context-meter.png"><img src="./images/thumbs/context-meter.png" alt="上下文占用" width="56" height="56" /></a>
<a href="./images/auto-model-picker.png"><img src="./images/thumbs/auto-model-picker.png" alt="Auto 选择" width="56" height="56" /></a>
<a href="./images/auto-routing-settings.png"><img src="./images/thumbs/auto-routing-settings.png" alt="Auto 路由" width="56" height="56" /></a>

## 浏览器控制、远程控制与网页聊天

这三项功能有独立配置与较多细节：

- [浏览器控制](./browser-control.md)：专用浏览器窗口、自然语言自动启动、演示录制与流程复用、批量采集与采集配方、后台静默运行、审批与安全边界。
- [远程控制](./remote-control.md)：微信 / Telegram / 飞书绑定、远程指令、回复推送、审批与提问。
- [网页聊天](./web-chat.md)：左栏官方网页聊天，导入当前对话或分享链接到工作区。

## 设置页与功能开关

设置 **智能体增强** 页包含：

- **功能：** 18 个开关，含浏览器控制 / 远程控制总开关与「浏览器设置」快捷入口。
- **浏览器控制：** 专用浏览器 / 运行时 / 工具与采集 / 无人值守授权。
- **远程连接：** 微信 / Telegram / 飞书配置。
- **模型与路由：** 辅助模型 / Auto。
- **关于：** 版本与说明。

<a href="./images/settings.png"><img src="./images/thumbs/settings.png" alt="设置" width="56" height="56" /></a>

功能开关：

- 默认开启：`history`（输入历史）、`optimize`（优化）、`predict`（建议下一条）、`quote`（划词引用）、`rollback`（检查点恢复）、`softPause`（运行进度）、`runAlerts`（运行通知）、`clearApproval`（清晰审批）、`contextInspect`（上下文检查）、`usage`（用量）、`sessionDelete`（删除会话）、`sessionMove`（移动到工作区）、`fileEdit`（文件编辑，含工作区其他文件夹）、`instructionsSkills`（技能）、`webChatBridge`（网页聊天）。
- 默认关闭：`browserAgent`（浏览器控制；Mac：`auto` / `chrome` / `safari`；Windows：`auto` / `chrome` / `edge`；Linux：`auto` / `chrome`）。
- 默认开启但未绑定不工作：`remoteControl`（远程控制；绑定码一次性、10 分钟有效；只控制已有会话）。

## 边界与隐私

- **隐私：**
  - 输入历史 / 划词引用不请求模型；优化 / 预测只发送必要草稿或最近一轮对话。
  - 账单与上下文在本地汇总；余额使用 Desktop 已保存凭据，插件不保存密钥；无遥测上传。
  - 与第三方插件能力重叠时只提示，不自动关闭对方。
- **通用边界：**
  - 运行进度里的暂停只拦住之后尚未发生的模型调用。
  - 运行通知走系统通知中心；Mac 由 Desktop 窗口发出，失败则回到应用后补提示。
  - 上下文占用与 Token 用量为估算 / 汇总，不是发票。
  - 检查点恢复不涉及进程、终端、未跟踪文件或二进制文件。
  - 工作区文件列出的文件夹来自官方工作区环境，可写范围由该环境决定。MCP 连接器由官方插件页管理。
  - 移动到工作区会先卸下空闲会话再改日志，侧栏标题保持不变；删除会话不可恢复。
  - 浏览器与远程控制的详细边界见各自文档。
