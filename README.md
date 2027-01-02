# DSH Agent Enhancer

[English](./README.en.md) | 简体中文

> 让 DeepSeek Harness Desktop **更好写、更好改、更好回退、更看得见用量与上下文**。  
> 能力嵌在官方会话与设置里，可在 **设置 → 智能体增强** 逐项开启或关闭。  
> 除 **浏览器控制** 默认关闭、**远程控制** 需先绑定聊天外，其余能力默认开启。

[![npm](https://img.shields.io/npm/v/dsh-agent-enhancer.svg)](https://www.npmjs.com/package/dsh-agent-enhancer)
[![DSH](https://img.shields.io/badge/DSH-%3E%3D0.4.0--rc.1%20%3C0.5.0-blue)](https://www.npmjs.com/package/dsh-agent-enhancer)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

## 核心能力

| 能力 | 你能得到什么 |
| --- | --- |
| **写提示** | `Alt+R` 输入历史、一键优化、输入框占位提示里的建议下一条、预览 / 代码编辑器 / 终端划词引用 |
| **运行进度** | 输入框上方显示当前步骤与用时，并可暂停后续模型调用 |
| **通知与审批** | 结束 / 待批准 / 出错通知；官方同款清晰审批卡，支持双语摘要与后台会话接管 |
| **检查点恢复** | 对话与时间线一键恢复，可撤销，可选恢复已跟踪文本文件 |
| **工作区** | 工作区多文件夹浏览（用官方预览/编辑器打开文件）、技能管理、会话移动 |
| **用量与路由** | Token 用量 / 账号余额、上下文占用与一键压缩、Auto 模型路由 |
| **浏览器控制** | 专用浏览器、自然语言自动启动、演示录制与流程、批量采集与配方、后台静默运行 |
| **远程控制** | 在微信 / Telegram / 飞书查看任务、审批、提问，暂停 / 继续任务 |
| **网页聊天** | 左栏官方网页聊天，当前对话或分享链接一键导入工作区 |

**详细文档：**

- [功能详解](./docs/features.md) · [English](./docs/features.en.md)
- [浏览器控制](./docs/browser-control.md) · [English](./docs/browser-control.en.md)
- [远程控制](./docs/remote-control.md) · [English](./docs/remote-control.en.md)
- [网页聊天](./docs/web-chat.md) · [English](./docs/web-chat.en.md)
- [开发与安装](./docs/development.md) · [English](./docs/development.en.md)

## 安装

| 方式 | 步骤 |
| --- | --- |
| **应用内（推荐）** | **设置 → 插件** 搜索 `dsh-agent-enhancer` → 安装 → 重启 |
| **CLI** | `dsh plugin --profile desktop add dsh-agent-enhancer@0.8.0` |
| **开发** | `corepack pnpm install --frozen-lockfile` → `corepack pnpm desktop:link` → 重启 |

**兼容：** 面向 Desktop / `desktop` profile。应用内安装会装当前最新插件。Desktop 还停在旧版本时，按下表安装对应插件。当前插件 `0.8.0` 的声明范围是 DSH `>=0.4.0-rc.1 <0.5.0-0`（开发与验收按 Desktop `0.4.1-alpha.2`）。

| 你的 DSH Desktop | 安装这个插件 |
| --- | --- |
| `0.4.1-alpha.2` | [`0.8.0`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.8.0) |
| `0.4.1-alpha.1` | [`0.7.4`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.7.4) |
| `0.4.0-rc.1`、`0.4.0-rc.2` | [`0.7.4`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.7.4) |
| `0.3.0-rc.1` ～ `0.3.0-rc.5` | [`0.6.5`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.6.5) |
| `0.2.2-rc.2` ～ `0.2.2-rc.5` | [`0.5.4`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.5.4) |
| `0.2.2-rc.1` | [`0.3.11`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.3.11) |
| `0.2.1-rc.5` | [`0.3.0`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.3.0) |

`0.4.0-alpha.*`、`0.3.0-alpha.1`、`0.2.3-alpha.*` 以及更早的 Desktop 不在上表的验收范围内。旧版本请钉插件号安装，例如 `dsh plugin --profile desktop add dsh-agent-enhancer@0.6.5`。完整安装、卸载与本地开发见 [开发与安装](./docs/development.md)。

## 隐私

- 输入历史与划词引用不调用模型；优化 / 预测只发送必要草稿或最近一轮对话。
- 用量与上下文在本地汇总；余额使用 Desktop 已保存凭据，插件不保存密钥；无遥测上传。

## 开发

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm check   # 类型检查 + 测试 + 构建 + 打包校验
```

维护约定与不变量见 [AGENTS.md](./AGENTS.md)。

## 许可

[MIT](./LICENSE) · [CHANGELOG](./CHANGELOG.md)
