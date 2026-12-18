# DSH Agent Enhancer

English | [简体中文](./README.md)

> Make DeepSeek Harness Desktop **easier to write, refine, roll back, and see usage & context**.  
> Features live inside the official chat and settings. Defaults on; turn off individually under **Settings → Agent Enhancer**.

[![npm](https://img.shields.io/npm/v/dsh-agent-enhancer.svg)](https://www.npmjs.com/package/dsh-agent-enhancer)
[![DSH](https://img.shields.io/badge/DSH-%3E%3D0.3.0--rc.1%20%3C0.4.0-blue)](https://www.npmjs.com/package/dsh-agent-enhancer)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

---

## Features

Previews are 56×56 squares — click for the full image. UI language follows Desktop (`zh` / `en`).

| Capability | How | Preview |
| --- | --- | --- |
| **Write** | `Alt+R` search input history (`↑↓` browse stays official); **Optimize** (undo); after a reply, `Tab` for Suggest next; select in preview / editor / terminal → **Quote text** (chat uses official quote) | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/prompt-history.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/prompt-history.png" alt="Input history" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/optimize-and-predict.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/optimize-and-predict.png" alt="Optimize & suggest" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/select-to-quote.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/select-to-quote.png" alt="Quote" width="56" height="56" /></a> |
| **Pause next** | **Pause / Resume** on the latest user message: hold the next model call to save tokens; the current reply and in-flight tools still finish. Official Stop remains a hard interrupt | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/soft-pause-action.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/soft-pause-action.png" alt="Pause next" width="56" height="56" /></a> |
| **Run notifications** | Finish / approval / error alerts; default **when unfocused** (dual-monitor or another app), or background-only / always; OS notification while away, toast after focus if needed. On **Windows**, pending approvals can **Allow once / Deny** on the toast and questions can take a short reply when Electron supports it; clicking focuses the session | |
| **Clear approval** | On by default: official-style approval card with a bilingual headline (command / path / URL), raw arguments collapsed; Allow once / Allow for this conversation / Reject; Enter allows once, Esc denies; falls back to the official card on timeout. With remote control on, desktop and IM share the same ask | |
| **Tool keepalive** | On by default: while a turn runs for a long time (including short poll tools after a launch), show this step / latest step above the composer with elapsed time since that step started (session trajectory clock — distinct from “Deep searching” turn elapsed); after ~30s with no new output, add a “still working” keepalive. Does not change the official work-details setting; does not replace the official terminal block | |
| **Checkpoint restore** | Bubble or timeline **Restore to here** (optional tracked text files) → preview → confirm; **+** / `/` **Undo restore** | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/checkpoint-timeline-entry.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/checkpoint-timeline-entry.png" alt="Timeline" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/rollback-entry.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/rollback-entry.png" alt="Restore entry" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/rollback-preview.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/rollback-preview.png" alt="Preview" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/undo-restore.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/undo-restore.png" alt="Undo" width="56" height="56" /></a> |
| **Workspace** | Preview **Edit** (Monaco); guide capsule **Extra folders**; left-nav **Skills** (Plugins-page chrome: list · Add dialog · detail; GitHub·Zip → `~/.agents/skills` → `/`); for **MCP connectors** use Desktop **Plugins → Connectors** (`@deepseek-ai/dsh-client-ui-connectors`); session ⋯ **Move to workspace** (cold true-move: history and Session ID stay; later tools run in the new workspace folder) / **Delete session** | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/skills-mcp-left-nav.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/skills-mcp-left-nav.png" alt="Skills" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/file-edit-toolbar.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/file-edit-toolbar.png" alt="Edit" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/extra-folders.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/extra-folders.png" alt="Extra folders" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/session-move.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/session-move.png" alt="Move to workspace" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/session-delete.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/session-delete.png" alt="Delete session" width="56" height="56" /></a> |
| **Token usage** | Composer entry → usage summary; **Settings → Models** for account balance | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/token-usage-meter.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/token-usage-meter.png" alt="Token usage" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/model-bill.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/model-bill.png" alt="Usage" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/provider-balance.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/provider-balance.png" alt="Balance" width="56" height="56" /></a> |
| **Context usage** | Meter → right-pane details; one-click context compact | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/context-meter.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/context-meter.png" alt="Meter" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/context-details.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/context-details.png" alt="Details" width="56" height="56" /></a> |
| **Routing** | Pick **Auto** in the model list; map Instant / Thinking / Pro in settings | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/auto-model-picker.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/auto-model-picker.png" alt="Auto picker" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/auto-routing-settings.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/auto-routing-settings.png" alt="Auto routing" width="56" height="56" /></a> |
| **Web chat** | Enable in settings (**on by default**) → left nav opens official web chat; **Move to workspace** = **Import this conversation** (`history_messages` + Bearer) or **Import share link** (any account’s public share) → preview (Q&A only) → new workspace session; thinking / web cards written when the API payload includes them. For **bulk** `deepseek_data-*.zip`, use the official experimental DeepSeek chat import plugin. Does not connect web quota to the local API | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/web-chat-left-nav.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/web-chat-left-nav.png" alt="Web chat nav" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/web-chat-to-workspace.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/web-chat-to-workspace.png" alt="Move to workspace" width="56" height="56" /></a> |
| **Browser control** | Enable in settings (off by default) → pick dedicated browser: **Mac** Auto / Chrome / Safari; **Windows** Auto / Chrome / Edge. Chat or Alt+click can **auto-launch** a dedicated window; Settings/sidebar switch applies immediately; sidebar lists tabs and can mark one **read-only** (read, never click); mutations need approval by default (not with full access, or for a flow marked unattended); login wall “I’m done”; optional **debug & page emulation** (network / console / dark mode and viewport); **demonstration recording** lets you show a flow once (across tabs); the steps can be copied, sent into the composer, replayed right away, or **saved as a flow** to run again later (the agent can run one by name; values are named after the page, and dates can be "last week"; when a site changes a control it finishes the job and offers to remember the fix; a flow can be marked **unattended** — same site, time- and action-bounded, for scheduled runs (the budget is configurable in Settings; defaults to 20 minutes / 30 actions) — and every run leaves its result on the flow); idle tabs close after 10/30/60 minutes, or never. The agent can also call `browser_collect` to extract structured rows by item/field selectors across paginated pages, a URL template or infinite scroll (deduped; images/fonts/media blocked for speed; optional workspace CSV/JSON/JSONL/Markdown save with `{date}`/`{time}` placeholders; one approval, session origin grants apply; no login/captcha bypass). Recipes can be saved and rerun by name; `urlTemplate` supports 1–4 concurrent pages and failed loads retry. Not the official sidebar browser | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/browser-agent-guide.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/browser-agent-guide.png" alt="Browser control" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/browser-agent-flows.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/browser-agent-flows.png" alt="Saved flows" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/browser-agent-settings.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/browser-agent-settings.png" alt="Browser control settings" width="56" height="56" /></a> |
| **Remote control** | Settings → **Remote** tab (on by default; inert until paired) → WeChat QR, Telegram Bot Token, or Feishu App ID / Secret (prefer the Feishu agent-app template) → 6-digit bind code in that chat → then `任务` / `切 2` / `批准` / `拒绝` / `详情` / `暂停` / `继续` / `回答 …` or free-form follow-ups. Controls **existing** sessions only; every completed turn pushes the final answer; approvals / questions / failures push too. WeChat proactive push needs a recent inbound (`ret=-2` otherwise); Feishu is the reliable approval channel. A small remote pill stays in the corner while the feature switch is on | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/remote-control-feature.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/remote-control-feature.png" alt="Remote control" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/remote-feishu.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/remote-feishu.png" alt="Feishu setup" width="56" height="56" /></a> <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/remote-pill.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/remote-pill.png" alt="Remote pill" width="56" height="56" /></a> |
| **Settings** | **Features** eighteen toggles (simple rows inline; browser advanced folded) · **Remote** WeChat / Telegram / Feishu · **Models & routing** helpers / Auto · **About** notes | <a href="https://github.com/rebornace/dsh-agent-enhancer/blob/main/docs/images/settings.png"><img src="https://raw.githubusercontent.com/rebornace/dsh-agent-enhancer/main/docs/images/thumbs/settings.png" alt="Settings" width="56" height="56" /></a> |

**Limits (short):** Quote never calls a model; conversation text uses official chat quote — this plugin covers preview / editor / terminal; streaming replies and HTML/PDF/Excel previews are not quote sources yet. Checkpoint restore covers conversation and tracked text files only — not processes / terminals / untracked / binaries. Extra folders do not expand what the agent can access. Skills live in the left sidebar under Plugins; install from GitHub / Zip and invoke with `/`. MCP connectors are not in this plugin — use **Plugins → Connectors**. Move to workspace only accepts a cold session (not running; may unload from memory first); close a busy or stuck session before moving. Session delete is permanent. Context usage is approximate; “≈ ¥” is not an invoice. Pause next only holds **later** model calls. Run notifications use the system notification center, or a toast after you return. Web chat embeds `chat.deepseek.com` (sign in on the page the first time); Move to workspace is Import this conversation / Import share link (preview shows Q&A only; thinking written when the API includes it); for bulk ZIP use the official DeepSeek chat import plugin; does not connect web quota to the local API. Browser batch collection is selector-based only, caps at 50 pages / 2000 rows per call, and workspace saves follow the 2 MB edit limit; it does not log in or bypass captchas. Browser control uses a platform dedicated window (Mac: Safari/WebKit or Chrome; Windows: Chrome or Edge; separate profile can keep login). On Mac, the Safari option drives Playwright WebKit (Safari engine), **not** everyday Safari.app; chat or Alt+click can auto-launch; mutations need approval by default (full access or an unattended flow excepted); does not bypass login walls; turning the toggle off removes tools and closes the dedicated browser. A read-only tab blocks clicks, typing, in-tab navigation and flow replay only (reading and scrolling still work); debug tools record URLs, status, timing and console text — **never headers, cookies or bodies** — and mask secret-looking query values; idle tabs close after the chosen 10/30/60 minutes (or never), never the bound, active or last one.

Feature toggles: `history` · `optimize` · `predict` · `quote` · `rollback` · `softPause` · `runAlerts` · `toolAlive` · `clearApproval` · `contextInspect` · `usage` · `sessionDelete` · `sessionMove` · `fileEdit` · `instructionsSkills` · `webChatBridge` (all default on; Extra folders follows `fileEdit`; web chat: import this conversation / import share link; create workspace when moving; `sessionMove`: cold true-move to another workspace; `toolAlive`: per-step elapsed + quiet keepalive above the composer; `clearApproval`: bilingual clear approval card, falls back to official on timeout) · `browserAgent` (**off by default**; Mac: `auto`/`chrome`/`safari`; Windows: `auto`/`chrome`/`edge`; mutation approval is dialog-only) · `remoteControl` (**on by default**, inert until paired; WeChat QR / Telegram Bot Token / Feishu; one-shot bind codes; existing sessions only).

---

## Install

Targets **Desktop / the `desktop` profile** (do not validate with `web`). Quit Desktop (including tray) first.

| Method | Steps |
| --- | --- |
| **In-app (recommended)** | **Settings → Plugins** → search `dsh-agent-enhancer` / **Agent Enhancer** → install → restart |
| **CLI** | `dsh plugin --profile desktop add dsh-agent-enhancer@0.6.3` |
| **Dev** | `corepack pnpm install --frozen-lockfile` → `corepack pnpm desktop:link` → restart; back to npm: `corepack pnpm desktop:npm` |

Optional market: [dsh-market](https://github.com/dsh-market/dsh-market) (in-app search `dshmarket`; do not use the `web` profile). Remove legacy `dsh-composer-enhancer` before installing this package.

> Do not install into Desktop with `dsh plugin --profile web …`. Do not `add` / `link:` / `file:` a repo path (Windows Junctions expose `node_modules` and leave the plugin off). Use `desktop:link` (pack snapshot; re-link after code changes).

**Uninstall:** in-app remove, or `dsh plugin --profile desktop remove dsh-agent-enhancer`. For a linked dev install, do not `remove` blindly — edit the profile `package.json`, then delete only the `node_modules` link.

**Compatibility:** DSH `>=0.3.0-rc.1 <0.4.0-0`.

---

## Privacy

- History / select-to-quote: no model calls. Optimize / predict: only the needed draft or latest completed turn.
- Bill and context stay local; balances use Desktop-stored credentials — this plugin ships no keys. No telemetry upload.
- Overlap with third-party plugins is hinted only; never auto-disabled.

---

## Development

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm check   # typecheck + test + build + pack verify
```

**Mac Desktop link:**

```bash
# Optional: Safari/WebKit engine (needed for Auto-prefer / locked Safari)
npx playwright install webkit

# Quit Desktop (including tray), then link the local pack
./scripts/mac-desktop-link.sh
# Equivalent: corepack pnpm desktop:link → restart DeepSeek Harness
```

If `dsh` is not on PATH on Mac, use the app-bundled CLI:  
`/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`

`src/host/` · `src/client/` · `tests/` · `lib/` build output · `docs/images/` screenshots (`thumbs/` via `scripts/make-readme-thumbs.py`).

Plugin version updates: use official Desktop plugin updates. This plugin no longer ships an About-page self-updater.

**Boundaries:** the browser agent drives its own dedicated window, not your everyday browser. Extensions such as real login state or file upload are evaluated against real use instead of being promised here. Priorities and invariants live in [AGENTS.md](./AGENTS.md).

---

## License

[MIT](./LICENSE) · [CHANGELOG](./CHANGELOG.md) · [Iteration priority](./AGENTS.md)
