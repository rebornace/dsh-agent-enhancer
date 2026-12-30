# Remote control

English | [简体中文](./remote-control.md)

> Check running sessions, send instructions and answer approvals or questions from WeChat, Telegram or Feishu. The master switch lives in **Settings → Agent Enhancer → Features → Remote control**. It is **on by default**, but stays inert until a chat is paired; channel setup lives on the **Remote** tab.

## Channels

| Channel | Connection | Notes |
| --- | --- | --- |
| **WeChat** | QR login (iLink) | Supports proactive push, but needs a recent inbound message for its context token |
| **Telegram** | Bot Token long polling | Inline buttons and cards; may be unreachable on some networks |
| **Feishu** | Self-built app App ID + App Secret, WebSocket long connection | No public URL needed; recommended for reliable approval pushes |

For Feishu, prefer the card’s **Create Feishu agent app** template, which configures the bot, scopes, events and card callback; the manual path is also available:

- Events / scopes: `im:message.p2p_msg:readonly` and `im:message:send_as_bot`; add `im:message.readonly` when using card callbacks.
- Set `card.action.trigger` under **Callback configuration**, not the event list.
- Direct messages only; no public webhook required.
- The plugin install does not include the Feishu SDK. The first connect validates the App ID / Secret, then downloads the Feishu components and caches them on this machine. A failed download does not save the credentials, and the connect can be retried. A later start with saved credentials also downloads them when the local copy is missing. Later starts reuse the local cache.

## Pairing a chat

1. Connect the channel (WeChat QR, Telegram Bot Token, or Feishu App ID / Secret).
2. Generate a **6-digit bind code**.
3. Send the code to the bot in that chat.

Rules:

- Codes are one-shot, kept in memory only and valid for **10 minutes**.
- Codes are channel-scoped: sending a WeChat code to the Telegram bot is refused without consuming the code.
- Bindings persist; channel tokens live in the host credential service, never as plaintext in the bindings file.
- Unbinding or stopping the last channel releases every waiting approval (reject) and question (empty answer), so tools never hang.

## Chat commands

After pairing, send these commands:

- `任务` — task list and picker buttons.
- `切 2` — focus a task (focus sticks to the chat; `切1`, `切换1`, `选1` are accepted).
- `批准 a3f9` / `拒绝 a3f9` — answer a pending approval (`批准a3f9` also works).
- `详情` / `详情 2` — live answer and pending items for a task.
- `暂停` / `继续` — pause next / resume. Follows the **Run progress** switch.
- `回答 …` — reply to a pending question.
- Any other text — follow-up instruction for the focused task.

Behavior:

- Controls **existing sessions only**; never creates a session.
- Focus is stored on the chat’s binding row; after a host restart it is restored only if the task still exists.
- With a focused task, its card shows only that task’s status, pending items, latest answer and actions; the task-list picker belongs to `任务` alone.
- `详情` shows the live answer; if the turn ended before the channel or host started, it reads the last assistant text from session history rather than returning status only.
- Numbered control words (`切1`, `批准a3f9`, a bare `1` after a list) are commands; a sentence merely starting with one (`继续优化这段`, `暂停吧`) stays a message. Approvals are never inferred from casual text.
- Telegram replies and pushed cards use inline keyboards; every callback query is acknowledged.

## Approvals, questions & pushes

- Every **completed turn** pushes the model’s final answer to every paired chat, whether the turn started on the desktop or in a chat.
- Approval requests, questions, failures and collection failures are pushed too.
- **Approvals appear on both surfaces:** desktop and chat. If the desktop decides first, the remote card is withdrawn and all paired chats are notified; if a chat decides first, it returns the official approval outcome. A second tap after a decision reports “nothing pending”, never a second decision.
- Every decision notifies all paired chats with its source (Desktop / WeChat / Telegram / Feishu).
- **Host-timed questions:** while a timed question (for example system-input approval) is pending, interacting via any paired chat extends the host deadline. Timeout or abort pushes an expired notice and never a made-up decision.
- **Pending asks are not persisted:** after a host restart, old cards are history, not buttons.
- **Closing a channel:** when the last channel stops or logs out, pending approvals are rejected and pending questions answered empty so no tool hangs.

## Channel caveats

- **WeChat iLink:** proactive push needs the context token from a recent inbound message; if you have not messaged the bot for a while, sends may fail with `ret=-2`. Message the bot once to recover. More than 2 hours without a WeChat inbound message triggers a throttled desktop notice (on Mac the Desktop window posts the system notification); a rejected push marks the real reason on the channel card instead of showing “connected”.
- **Telegram:** some networks cannot reach it; prefer Feishu when reliable approval pushes matter.
- **Inbound media:** WeChat voice is transcribed directly; Telegram / Feishu accept text only. View inbound images and files on the computer. When “Failure screenshot push” is on, collection failure screenshots go to Telegram / Feishu while WeChat receives the text summary only.
- **Remote pill:** while the feature is on, a small pill stays in the bottom-right corner. Its green dot/count shows connected channels; one click pauses / resumes all, and the caret toggles each channel. Turning the master switch off hides the pill.
- **Security:** channel tokens never reach the client; optional debug logs are metadata-only and never include message content; each bind code only works on its own channel.

## Limits

- Existing sessions only; no new sessions.
- Bind codes are one-shot, valid for 10 minutes and kept in memory only.
- Pending approvals do not survive a host restart.
- WeChat and Telegram delivery depend on the platform and network; Feishu’s long connection is the most reliable.
- Turning the master switch off hides the pill and stops all channels; per-channel flags persist and still obey the master switch.
