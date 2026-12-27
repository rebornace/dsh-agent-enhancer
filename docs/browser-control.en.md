# Browser control

English | [简体中文](./browser-control.md)

> Lets the agent drive a dedicated browser window for opening pages, clicking, typing, demonstration recording and batch collection. The master switch lives in **Settings → Agent Enhancer → Features → Browser control** and is **off by default**; when enabled, everything else is configured on the dedicated **Browser control** tab.

## Enable & settings

- **Features** keeps the master switch and a **Browser settings** shortcut.
- The **Browser control** tab has three groups:
  - **Browser & runtime:** dedicated browser, background/headless mode, idle close, debug and demonstration recording.
  - **Tools & collection:** browser tools, batch collection, collection recipes, failure screenshot push and related options.
  - **Unattended grants:** time and action budget for unattended flows.
- Settings and sidebar toggles apply immediately at runtime; turning the master switch off removes the browser tools and closes the dedicated browser.
- This is a dedicated browser separate from the official sidebar web viewer; it never attaches to your everyday browser.

## Dedicated browser & runtime

| Platform | Choices | Auto order |
| --- | --- | --- |
| **macOS** | Auto / Chrome / Safari (no Edge) | WebKit → Chrome |
| **Windows** | Auto / Chrome / Edge | Edge → Chrome |
| **Linux** | Auto / Chrome | Chrome |

- Every channel uses its own dedicated profile; login state stays in that profile.
- On Mac, **Safari** drives Playwright **WebKit** (Safari engine), **not** everyday `Safari.app`; require Safari.app on the machine and install the engine with `npx playwright install webkit`. The sidebar reports a missing engine before launch; Auto says it will use Chrome when WebKit is absent.
- Once Auto successfully falls back to a channel, it stays on that channel for the run instead of flapping or restarting between tool calls.
- A chat request or `Alt+click` can **auto-launch** the dedicated window.
- **Run in background:** a windowless mode on the same profile for scheduled/unattended tasks; toggling restarts the dedicated browser. Turn it off when scanning a QR code, signing in or watching the page. `browser_screenshot` keeps working headless.
- **Idle close:** close idle tabs after 10 / 30 / 60 minutes or never; the bound, active and last tab are never auto-closed.

## Natural-language requests

Phrases like “browser” or “open” are not required. A site name or URL plus look up, compare, count, collect, extract or save live page data starts with `browser_navigate`, then `browser_collect` / `browser_snapshot` / `browser_extract` — not CUA, PowerShell or ad-hoc Playwright scripts for page fetching. Raw facts that need no page interaction can still use `web_search` / `web_fetch`.

## Tabs & read-only

- The right sidebar lists dedicated-browser tabs for switching and management.
- Mark a tab **read-only** to block clicks, typing, in-tab navigation and flow replay; reading and scrolling keep working.
- Demonstration recording spans tabs and tags each action with its tab.

## Approval & safety

- **Mutations need approval by default**; official full access, policy `never`, or a flow marked unattended skip the per-call browser approval card.
- Use the same card as Clear approval with a targeted control thumbnail and headline; actions are 拒绝 / 允许本站本次会话 / 允许本次; `Enter` allows once, `Esc` rejects.
- When the approval belongs to a background session, the card appears in the current session composer, labeled “From session: …” with **Open session**.
- **Allow this site for this conversation:** keyed by scheme + registrable main domain, so subdomains of the same main domain (e.g. `hotel.example.com`, `www.example.com`, `example.com`) share one grant for the session; multi-label public suffixes such as `com.cn` stay separate per main domain; `localhost` and IP literals keep their port. Same scheme only — `http` and `https` never share.
- **Wait:** the browser approval card waits **15 minutes** on its own; timing out reports “approval timed out, action not run” and records an error rather than pretending the user denied it.
- **Read-only tabs** also cover flow replay and saved demo flows, so a recorded flow can never bypass a read-only tab.
- **Login wall / captcha / 2FA:** press “I’m done” after signing in yourself; never types passwords, auto-logs-in or skips captchas.
- **Remote sharing:** with Remote control on, desktop and paired chats share the same decision.
- **Debug & page emulation:** network, console, dark mode and viewport. Debug capture records URLs, status, timing and console text only — **never request headers, cookies or response bodies** — and masks secret-looking query values.

## Demonstration recording & flows

- Say “I’ll show you” or call `browser_demonstrate`, perform the flow once, and the plugin records numbered click / fill / Enter / navigation steps.
- Recording covers every tab, including tabs opened during recording.
- Steps can be copied, sent to the composer for immediate replay, or **saved as a flow** to run by name later.
- **Parameters:** visible page labels become variable names (Chinese included, e.g. “start date”); date phrases like today / last week / last quarter resolve to local dates before the model sees them; passwords and other masked secrets are never parameterised.
- **Flow repairs:** when a site changes a control, the flow stops and proposes a locator repair; steps are rewritten only after you explicitly accept, with an undoable version history — never applied silently.
- **Unattended:** mark a flow unattended to grant one bounded grant for that flow’s site on each run (default 20 minutes / 30 actions, adjustable in Settings from 5–60 minutes / 10–200 actions). It is never persisted, never covers another site, and is revoked on expiry, refusal or abort.
- **Run history:** each run records `lastRun` on the flow (time, ok / stopped / failed, counts, short reason), never page content.
- **Convert to fast collection:** a saved flow containing only open-page + next-page click / load-more click / scroll can be converted from its flow menu. The host probes repeated items and fields on the current page, previews one page, then saves a same-name `browser_collect` recipe so later runs need no model call. Flows with form fills, filters or other clicks are refused with the exact step that cannot be converted; keep them as demonstration flows.

## Batch collection (`browser_collect`)

- Extracts repeated rows in one tool call with item + field CSS selectors:
  - `nextSelector`: next-page click;
  - `urlTemplate` (with `{page}`): URL-template pagination, with `concurrency` 1–4 (default 1);
  - `scroll`: infinite scrolling.
  - These three modes are mutually exclusive; `retries` 0–3 (default 1) retries timeout / 5xx / 408 / 429 loads.
- **Caps:** defaults are 10 pages / 200 rows; edit default pages/items and max pages/items/fields under **Browser control → Tools & collection → Collection limits** (default caps: 2000 pages / 100000 unique rows / 200 fields; ranges 1–10000 pages, 1–1000000 rows, 1–1000 fields). Changes apply immediately; a default never exceeds its maximum.
- **Resource blocking:** images, fonts and media are blocked by default for speed (`blockResources: false` opts out).
- **Saving:** `saveTo` writes into the workspace as CSV / JSON / JSONL / Markdown by extension, with `{date}` / `{time}` placeholders, obeying the workspace file sandbox with a 64 MB collection output write cap (ordinary file editing keeps the 2 MB limit).
- **Preview:** saved results up to 25 rows list every row in the return value; larger results return a 3-row preview and the saved path so the agent can read the file to count or summarize.
- **Collection recipes:** add `saveRecipe: "name"` on a first run to store the config in `collect-recipes.json` under plugin data (up to 50 recipes, no page content or screenshots). Reuse with `browser_collect { recipe: "name", ...overrides }`, or list / rename / delete with `browser_collect_recipes`. The right-sidebar **Collection** panel lists recipes, fields, limits, save paths and last results, and can rename, delete or insert a run request into the composer (it never runs a collection directly).
- **Failure screenshot push:** requires Remote control on and a paired chat; triggers only on zero rows, page load failure or failed pages (at most once per session per 15 seconds). It pushes a summary to paired chats and the viewport screenshot to Telegram / Feishu (WeChat gets the text summary only). The screenshot is never persisted or logged; approval denial, cancellation or invalid selectors never trigger it; turn it off under **Tools & collection**.
- **Limits:** selector-based only, no visual guessing; no auto-login or captcha bypass; read-only tabs and normal approval rules still apply.

## Safety & scope

- Browser tools only control the dedicated browser window, never your everyday browser.
- Turning Browser control off removes tools and closes the dedicated browser; toggling background mode restarts it.
- No promise of bypassing login walls or captchas; real login state and file uploads are evaluated against actual sites.
- Remote approval / question / failure pushes are covered in [Remote control](./remote-control.en.md); install and development commands are in [Development & install](./development.en.md).
