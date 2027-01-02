# DSH Agent Enhancer

English | [简体中文](./README.md)

> Make DeepSeek Harness Desktop **easier to write, refine, roll back, and see usage & context**.  
> Features live inside the official chat and settings. Toggle each one under **Settings → Agent Enhancer**.  
> Everything is on by default except **Browser control** (off by default) and **Remote control** (on, but inert until a chat is paired).

[![npm](https://img.shields.io/npm/v/dsh-agent-enhancer.svg)](https://www.npmjs.com/package/dsh-agent-enhancer)
[![DSH](https://img.shields.io/badge/DSH-%3E%3D0.4.0--rc.1%20%3C0.5.0-blue)](https://www.npmjs.com/package/dsh-agent-enhancer)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

## Core capabilities

| Capability | What you get |
| --- | --- |
| **Writing prompts** | `Alt+R` input history, one-click Optimize, Suggest next in the input placeholder, quote text in preview / code editor / terminal |
| **Run progress** | Current step and elapsed time above the composer, with pause for later model calls |
| **Notifications & approval** | Alerts for finish / approval / error; clear official-style approval card with bilingual summaries and background-session takeover |
| **Checkpoint restore** | Restore conversation and timeline checkpoints, with undo and optional tracked text files |
| **Workspace** | Multi-folder workspace browsing (open files in the official preview/editor), skills management, session move |
| **Usage & routing** | Token usage / account balance, context meter and one-click compact, Auto model routing |
| **Browser control** | Dedicated browser, natural-language auto-launch, demonstration flows, batch collection and recipes, background mode |
| **Remote control** | Check tasks, answer approvals and questions, pause / resume from WeChat / Telegram / Feishu |
| **Web chat** | Official web chat in the left nav; import the current conversation or a share link into a workspace |

**Documentation:**

- [Features](./docs/features.en.md) · [简体中文](./docs/features.md)
- [Browser control](./docs/browser-control.en.md) · [简体中文](./docs/browser-control.md)
- [Remote control](./docs/remote-control.en.md) · [简体中文](./docs/remote-control.md)
- [Web chat](./docs/web-chat.en.md) · [简体中文](./docs/web-chat.md)
- [Development & install](./docs/development.en.md) · [简体中文](./docs/development.md)

## Install

| Method | Steps |
| --- | --- |
| **In-app (recommended)** | **Settings → Plugins** → search `dsh-agent-enhancer` → install → restart |
| **CLI** | `dsh plugin --profile desktop add dsh-agent-enhancer@0.8.0` |
| **Dev** | `corepack pnpm install --frozen-lockfile` → `corepack pnpm desktop:link` → restart |

**Compatibility:** Desktop / `desktop` profile only. In-app install takes the current plugin. If Desktop is still on an older host, install the matching plugin from this table. Plugin `0.8.0` declares DSH `>=0.4.0-rc.1 <0.5.0-0` (built and verified against Desktop `0.4.1-alpha.2`).

| Your DSH Desktop | Install this plugin |
| --- | --- |
| `0.4.1-alpha.2` | [`0.8.0`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.8.0) |
| `0.4.1-alpha.1` | [`0.7.4`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.7.4) |
| `0.4.0-rc.1`, `0.4.0-rc.2` | [`0.7.4`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.7.4) |
| `0.3.0-rc.1` through `0.3.0-rc.5` | [`0.6.5`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.6.5) |
| `0.2.2-rc.2` through `0.2.2-rc.5` | [`0.5.4`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.5.4) |
| `0.2.2-rc.1` | [`0.3.11`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.3.11) |
| `0.2.1-rc.5` | [`0.3.0`](https://www.npmjs.com/package/dsh-agent-enhancer/v/0.3.0) |

`0.4.0-alpha.*`, `0.3.0-alpha.1`, `0.2.3-alpha.*`, and earlier Desktop builds are outside the verified rows above. Pin an older plugin when needed, for example `dsh plugin --profile desktop add dsh-agent-enhancer@0.6.5`. Full install, uninstall and local development details live in [Development & install](./docs/development.en.md).

## Privacy

- Input history and quote make no model calls; optimize / predict send only the needed draft or latest completed turn.
- Usage and context are summarized locally; balances use Desktop-stored credentials — this plugin ships no keys; no telemetry upload.

## Development

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm check   # typecheck + test + build + pack verify
```

Contributor conventions and invariants live in [AGENTS.md](./AGENTS.md).

## License

[MIT](./LICENSE) · [CHANGELOG](./CHANGELOG.md)
