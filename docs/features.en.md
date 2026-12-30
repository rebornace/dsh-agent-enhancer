# Features

English | [简体中文](./features.md)

> This is the full feature reference for [README](../README.en.md). Browser control, remote control, web chat and development have their own guides: [Browser control](./browser-control.en.md), [Remote control](./remote-control.en.md), [Web chat](./web-chat.en.md), [Development & install](./development.en.md).

Every capability lives inside the official DeepSeek Harness Desktop chat and settings. Toggle each one under **Settings → Agent Enhancer**. UI language follows Desktop (`zh` / `en`).

## Writing prompts

- `Alt+R` searches input history (`↑↓` browsing stays official).
- **Optimize** on the right rewrites the current input and can be undone.
- After a reply, **Suggest next** appears in the input placeholder; `Tab` accepts it. A long suggestion wraps and the composer grows with it. Clearing the draft after typing shows the same suggestion again.
- Select text in preview, editor or terminal and choose **Quote text**; chat text uses the official quote.
- **Limits:** quote does not call a model; streaming replies and HTML / PDF / Excel previews are not quote sources yet. Covers preview, editor and terminal; the official chat quote stays in place.

Previews:

<a href="./images/prompt-history.png"><img src="./images/thumbs/prompt-history.png" alt="Input history" width="56" height="56" /></a>
<a href="./images/optimize-and-predict.png"><img src="./images/thumbs/optimize-and-predict.png" alt="Optimize & suggest" width="56" height="56" /></a>
<a href="./images/select-to-quote.png"><img src="./images/thumbs/select-to-quote.png" alt="Quote" width="56" height="56" /></a>

## Run progress

On by default. Turning it off hides both the strip and pause.

- While a task runs, the strip above the composer shows the current step and elapsed time, with **Pause next**.
- After pause, the strip says later model calls are held; the current reply and in-flight tools still finish. The button becomes **Resume**.
- Pause only holds model calls that have **not happened yet**. Official Stop remains a hard interrupt.
- If a subagent is still running after this turn ends, the strip stays so you can hold the next step.

## Run notifications

- Alerts for finished turns, pending approvals and errors.
- Default **when unfocused** (dual-monitor or another app also alerts); choose background-only or always. Unfocused uses OS notifications; a toast can follow after you return.
- Clicking a notification opens that session.
- **Mac:** the Desktop window posts the system notification, because the plugin host process cannot load Electron `Notification`. macOS may ask for permission the first time; if notifications are turned off in System Settings, a toast appears after you return. Allow / Deny / short reply on the banner stay Windows-only.
- **Windows:** pending approval toasts can **Allow once / Deny**; questions accept a short reply when Electron supports it.

## Clear approval

On by default.

- Same card style as the official approval plus a bilingual readable summary (command / path / URL); raw arguments are collapsed by default.
- Actions: **Allow once / Allow for this conversation / Reject**; `Enter` allows once, `Esc` rejects; timeout falls back to the official card.
- When the approval belongs to a **background session**, the same composer approval card takes over the composer of the session you are viewing, labeled “From session: …” with **Open session**. Opening the owning session moves the card there with no duplicate; it never covers another pending question / approval in the current session.
- With Remote control on, desktop and IM share the same decision (first decision wins).
- Browser mutations use their own same-style card with a target thumbnail and a 15-minute wait; see [Browser control](./browser-control.en.md).

## Checkpoint restore

- In a message bubble or the timeline choose **Restore to here** (optionally include tracked text files) → preview → confirm. A session has one restore point; restoring another turn replaces it, including a turn the current restore already withdrew. The preview lists the user and assistant conversation that will be withdrawn, plus tracked files; runtime injections, empty replies, tool rows and system rows are counted, not dumped. Timeline dates follow the recorded turn start, including conversation-only rows filled in later.
- Use **+** or `/` and choose **Undo restore**. One undo ends the restore and brings the conversation back. Turns and files created after the restore stay. If tracked files conflict, undo can still bring back the conversation only.
- **Limits:** covers conversation and tracked text files only; never processes, terminals, untracked files or binaries.

Previews:

<a href="./images/checkpoint-timeline-entry.png"><img src="./images/thumbs/checkpoint-timeline-entry.png" alt="Timeline" width="56" height="56" /></a>
<a href="./images/rollback-entry.png"><img src="./images/thumbs/rollback-entry.png" alt="Restore entry" width="56" height="56" /></a>
<a href="./images/rollback-preview.png"><img src="./images/thumbs/rollback-preview.png" alt="Preview" width="56" height="56" /></a>
<a href="./images/undo-restore.png"><img src="./images/thumbs/undo-restore.png" alt="Undo" width="56" height="56" /></a>

## Workspace, file editing, skills & sessions

- **File editing:** **Edit** in preview (Monaco: line numbers, find in file, copy, wrap, and the same language name as official preview). With file editing on, a workspace that has more than one folder lists every folder as a sibling root in **Workspace files**, session directory first, including the tree beside a file preview. Search covers the session directory. Add or remove folders in **Edit workspace**. Saves stay under the current session permission, including on a blank session that has not started its first turn.
- **Skills:** a top-level left-nav entry under Plugins (list / Add dialog / detail, matching the official Plugins page). Install from GitHub or Zip into `~/.agents/skills`, `~/.dsh/skills` or the project directory; invoke with `/`.
- **MCP connectors:** not part of this plugin — use Desktop **Plugins → Connectors**.
- **Move to workspace:** session ⋯ → **Move to workspace** accepts sessions that are not running (unload from memory first if needed). Busy or stuck sessions must be closed first. A true move keeps history and Session ID, switches the session onto the target workspace environment, and later tools run in the new workspace folder and its extra folders.
- **Delete session:** permanent; an idle session can be deleted even if it is still open. Deleting removes that session plus its subagent and side conversations, and purges this plugin’s persisted data for every deleted id.

Previews:

<a href="./images/skills-mcp-left-nav.png"><img src="./images/thumbs/skills-mcp-left-nav.png" alt="Skills" width="56" height="56" /></a>
<a href="./images/file-edit-toolbar.png"><img src="./images/thumbs/file-edit-toolbar.png" alt="Edit" width="56" height="56" /></a>
<a href="./images/session-move.png"><img src="./images/thumbs/session-move.png" alt="Move to workspace" width="56" height="56" /></a>
<a href="./images/session-delete.png"><img src="./images/thumbs/session-delete.png" alt="Delete session" width="56" height="56" /></a>

## Token usage, context & Auto routing

- **Token usage:** composer entry → usage summary; **Settings → Models** for account balance. Bills and context are summarized locally; balances use credentials already stored by Desktop — this plugin ships no keys; “≈ ¥” is not an invoice.
- **Context usage:** click the composer meter to open the official System / Tools / Messages card. Opening a category uses the full right-sidebar pane as one scrolling page for the occupancy report and the item list: context size, tokens used, remaining window, occupancy ring, category totals, and system, tool, and message items. Filter or search them, then open one to read the full text. When the window is nearly full, the report shows remaining space and compact context. After a session has been compacted, the sidebar shows **Compaction summary**; opening it shows the full summary. Compact context is an icon; hover for the explanation. Values are estimates.
- **Auto routing:** pick **Auto** in the model list; map Instant / Thinking / Pro in settings.

Previews:

<a href="./images/token-usage-meter.png"><img src="./images/thumbs/token-usage-meter.png" alt="Token usage" width="56" height="56" /></a>
<a href="./images/model-bill.png"><img src="./images/thumbs/model-bill.png" alt="Usage" width="56" height="56" /></a>
<a href="./images/provider-balance.png"><img src="./images/thumbs/provider-balance.png" alt="Balance" width="56" height="56" /></a>
<a href="./images/context-meter.png"><img src="./images/thumbs/context-meter.png" alt="Meter" width="56" height="56" /></a>
<a href="./images/auto-model-picker.png"><img src="./images/thumbs/auto-model-picker.png" alt="Auto picker" width="56" height="56" /></a>
<a href="./images/auto-routing-settings.png"><img src="./images/thumbs/auto-routing-settings.png" alt="Auto routing" width="56" height="56" /></a>

## Browser control, remote control & web chat

These have their own setup and details:

- [Browser control](./browser-control.en.md): dedicated browser window, natural-language auto-launch, demonstration recording and flows, batch collection and recipes, background mode, approvals and safety limits.
- [Remote control](./remote-control.en.md): WeChat / Telegram / Feishu pairing, chat commands, answer pushes, approvals and questions.
- [Web chat](./web-chat.en.md): official web chat in the left nav, import the current conversation or a share link into a workspace.

## Settings & feature toggles

The **Agent Enhancer** settings page contains:

- **Features:** 18 toggles, including Browser control / Remote control master switches and a Browser settings shortcut.
- **Browser control:** dedicated browser / runtime / tools & collection / unattended grants.
- **Remote:** WeChat / Telegram / Feishu setup.
- **Models & routing:** helper models / Auto.
- **About:** version and notes.

<a href="./images/settings.png"><img src="./images/thumbs/settings.png" alt="Settings" width="56" height="56" /></a>

Feature toggles:

- On by default: `history`, `optimize`, `predict`, `quote`, `rollback`, `softPause`, `runAlerts`, `clearApproval`, `contextInspect`, `usage`, `sessionDelete`, `sessionMove`, `fileEdit` (includes the workspace’s other folders), `instructionsSkills`, `webChatBridge`.
- Off by default: `browserAgent` (Mac: `auto` / `chrome` / `safari`; Windows: `auto` / `chrome` / `edge`; Linux: `auto` / `chrome`).
- On by default but inert until paired: `remoteControl` (one-shot 6-digit bind codes valid for 10 minutes; controls existing sessions only).

## Limits & privacy

- **Privacy:**
  - Input history / quote make no model calls; optimize / predict send only the needed draft or latest completed turn.
  - Bills and context are summarized locally; balances use Desktop-stored credentials — this plugin ships no secrets; no telemetry upload.
  - When a third-party plugin overlaps, this plugin only hints and never disables it.
- **General limits:**
  - Pause on the run-progress strip only holds model calls that have not happened yet.
  - Run notifications use the system notification center; on Mac the Desktop window posts them, and if that fails a toast appears after you return.
  - Context usage and token usage are estimates / summaries, not invoices.
  - Checkpoint restore never covers processes, terminals, untracked files or binaries.
  - The folders listed in Workspace files come from the official workspace environment, and writable scope follows that environment. MCP connectors are managed by the official Plugins page.
  - Move to workspace unloads an idle session before rewriting the log, and the sidebar title stays; deleted sessions cannot be recovered.
  - Detailed browser and remote limits live in their dedicated guides.
