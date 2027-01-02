# Development & install

English | [简体中文](./development.md)

> Targets **Desktop / the `desktop` profile** (do not validate with `web`). Quit Desktop (including tray) before installing or linking locally.

## Install

| Method | Steps |
| --- | --- |
| **In-app (recommended)** | **Settings → Plugins** → search `dsh-agent-enhancer` / **Agent Enhancer** → install → restart |
| **CLI** | `dsh plugin --profile desktop add dsh-agent-enhancer@0.8.0` |
| **Dev** | `corepack pnpm install --frozen-lockfile` → `corepack pnpm desktop:link` → restart; back to npm: `corepack pnpm desktop:npm` |

- Optional market: [dsh-market](https://github.com/dsh-market/dsh-market) (in-app search `dshmarket`; do not use the `web` profile).
- Remove legacy `dsh-composer-enhancer` before installing this package.
- Do not install into Desktop with `dsh plugin --profile web …`. Do not `add` / `link:` / `file:` a repo path (Windows Junctions expose `node_modules` and leave the plugin off). Use `desktop:link` for local development (pack snapshot; re-link after code changes).
- Uninstall: in-app remove, or `dsh plugin --profile desktop remove dsh-agent-enhancer`. For a linked dev install, do not `remove` blindly — edit the profile `package.json` to drop the dependency, then delete only the `node_modules` link.

## Compatibility

The plugin does not support two DSH major prerelease lines at once. After Desktop updates, match the local host version to a plugin release. In-app install takes the latest npm plugin; pin a version on an older Desktop.

| Your DSH Desktop | Install this plugin | Declared DSH range of that plugin |
| --- | --- | --- |
| `0.4.1-alpha.2` | `0.8.0` | `>=0.4.0-rc.1 <0.5.0-0` |
| `0.4.1-alpha.1` | `0.7.4` | `>=0.4.0-rc.1 <0.5.0-0` |
| `0.4.0-rc.1`, `0.4.0-rc.2` | `0.7.4` | `>=0.4.0-rc.1 <0.5.0-0` |
| `0.3.0-rc.1` through `0.3.0-rc.5` | `0.6.5` | `>=0.3.0-rc.1 <0.4.0-0` |
| `0.2.2-rc.2` through `0.2.2-rc.5` | `0.5.4` | `>=0.2.2-rc.2 <0.3.0-0` |
| `0.2.2-rc.1` | `0.3.11` | `>=0.2.2-rc.1 <0.3.0-0` |
| `0.2.1-rc.5` | `0.3.0` | `>=0.2.1-rc.5 <0.3.0-0` |

- Dev dependencies build and test against Desktop `0.4.1-alpha.2` (Cordis `4.3.1-alpha.3`). `0.8.0` removes the plugin's own session deletion and Monaco file editor in favor of official session deletion and the official sidebar editor; install `0.7.4` if you need those old entries or run Desktop `0.4.1-alpha.1` / `0.4.0`.
- `0.4.0-alpha.*`, `0.3.0-alpha.1`, `0.2.3-alpha.*`, and hosts older than `0.2.1-rc.5` were not verified on their own. Do not install from the table for those builds.
- Older Desktop CLI example: `dsh plugin --profile desktop add dsh-agent-enhancer@0.6.5`.

## Local development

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

## Repository layout

- `src/host/`: host logic and tools; `src/client/`: UI.
- `tests/`: test suite; `lib/`: build output.
- `docs/`: user guides (`features.md`, `browser-control.md`, `remote-control.md`, `web-chat.md` and `.en.md` counterparts) and screenshots (`docs/images/`; `thumbs/` via `scripts/make-readme-thumbs.py`).
- `AGENTS.md`: invariants, priorities and contributor conventions.

## Updates & docs

- Use official Desktop plugin updates; this plugin no longer ships an About-page self-updater.
- Details live in [Features](./features.en.md), [Browser control](./browser-control.en.md), [Remote control](./remote-control.en.md), [Web chat](./web-chat.en.md); changes live in [CHANGELOG](../CHANGELOG.md).
