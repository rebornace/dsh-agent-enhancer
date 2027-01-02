# 开发与安装

[English](./development.en.md) | 简体中文

> 面向 **Desktop / `desktop` profile**（不要用 `web` 验收）。安装或本地联调前请先退出 Desktop（含托盘）。

## 安装

| 方式 | 步骤 |
| --- | --- |
| **应用内（推荐）** | **设置 → 插件** 搜索 `dsh-agent-enhancer` / **智能体增强** → 安装 → 重启 |
| **CLI** | `dsh plugin --profile desktop add dsh-agent-enhancer@0.8.0` |
| **开发** | `corepack pnpm install --frozen-lockfile` → `corepack pnpm desktop:link` → 重启；切回线上：`corepack pnpm desktop:npm` |

- 可选市场：[dsh-market](https://github.com/dsh-market/dsh-market)（应用内搜索 `dshmarket`，勿用 `web` profile）。
- 曾装 `dsh-composer-enhancer` 请先卸载再安装本包。
- 不要 `dsh plugin --profile web …` 往桌面端安装；不要对仓库路径使用 `add` / `link:` / `file:`（Windows Junction 会暴露仓库 `node_modules`，插件会一直关闭）。本地开发请用 `desktop:link`（打包快照，修改代码后需重新 link）。
- 卸载：应用内卸载，或 `dsh plugin --profile desktop remove dsh-agent-enhancer`。开发安装勿直接 `remove`（可能删除源仓库）——先修改 profile 的 `package.json` 去掉依赖，再删除 `node_modules` 里的链接本身。

## 兼容表

插件不跨 DSH 大版本线同时支持。Desktop 升级后，先看本机版本，再装对应插件。应用内安装会装 npm 上的最新插件；旧 Desktop 请钉版本。

| 你的 DSH Desktop | 安装这个插件 | 该插件声明的 DSH 范围 |
| --- | --- | --- |
| `0.4.1-alpha.2` | `0.8.0` | `>=0.4.0-rc.1 <0.5.0-0` |
| `0.4.1-alpha.1` | `0.7.4` | `>=0.4.0-rc.1 <0.5.0-0` |
| `0.4.0-rc.1`、`0.4.0-rc.2` | `0.7.4` | `>=0.4.0-rc.1 <0.5.0-0` |
| `0.3.0-rc.1` ～ `0.3.0-rc.5` | `0.6.5` | `>=0.3.0-rc.1 <0.4.0-0` |
| `0.2.2-rc.2` ～ `0.2.2-rc.5` | `0.5.4` | `>=0.2.2-rc.2 <0.3.0-0` |
| `0.2.2-rc.1` | `0.3.11` | `>=0.2.2-rc.1 <0.3.0-0` |
| `0.2.1-rc.5` | `0.3.0` | `>=0.2.1-rc.5 <0.3.0-0` |

- 当前开发依赖按 Desktop `0.4.1-alpha.2`（Cordis `4.3.1-alpha.3`）构建和测试。`0.8.0` 移除了插件自带的会话删除与 Monaco 文件编辑，改用官方删除会话与官方侧栏编辑；仍需要这些旧入口或使用 `0.4.1-alpha.1` / `0.4.0` 的 Desktop，请安装 `0.7.4`。
- `0.4.0-alpha.*`、`0.3.0-alpha.1`、`0.2.3-alpha.*` 以及早于 `0.2.1-rc.5` 的版本没有单独验收，不要按上表安装。
- 旧 Desktop 的 CLI 示例：`dsh plugin --profile desktop add dsh-agent-enhancer@0.6.5`。

## 本地开发

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm check   # 类型检查 + 测试 + 构建 + 打包校验
```

**Mac 本地联调 Desktop：**

```bash
# 可选：Safari/WebKit 引擎（Auto 优先 / 锁定 Safari 时需要）
npx playwright install webkit

# 退出 Desktop（含托盘）后 link 本地包
./scripts/mac-desktop-link.sh
# 等价：corepack pnpm desktop:link → 重启 DeepSeek Harness
```

Mac 上若 PATH 没有 `dsh`，可使用 App 自带 CLI：  
`/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`

## 仓库结构

- `src/host/`：服务端逻辑与工具；`src/client/`：界面。
- `tests/`：测试；`lib/`：构建产物。
- `docs/`：用户文档（`features.md`、`browser-control.md`、`remote-control.md`、`web-chat.md` 及对应 `.en.md`）与截图（`docs/images/`，`thumbs/` 由 `scripts/make-readme-thumbs.py` 生成）。
- `AGENTS.md`：不变量、优先级与维护约定。

## 更新与文档

- 插件版本更新请使用官方 Desktop 插件更新；本插件不再提供「关于」页自检更新。
- 功能与边界见 [功能详解](./features.md)、[浏览器控制](./browser-control.md)、[远程控制](./remote-control.md)、[网页聊天](./web-chat.md)；变更记录见 [CHANGELOG](../CHANGELOG.md)。
