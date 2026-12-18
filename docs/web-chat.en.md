# Web chat

English | [简体中文](./web-chat.md)

> Embeds the official web chat (`chat.deepseek.com`) in the Desktop left nav and imports web conversations into local workspace sessions. The master switch lives in **Settings → Agent Enhancer → Features → Web chat** and is **on by default**.

## How to use

1. Open the official web chat from the left nav; sign in on the page the first time.
2. Use **Move to workspace** to turn a conversation into a local session:
   - **Import this conversation:** reads the current web session history (`history_messages` + guest Bearer).
   - **Import share link:** imports a public share from any account (`share/content`).
3. Preview lists Q&A only; confirming creates a new workspace session.
4. Thinking fragments, web search / fetch fragments returned by the API are written in the official session shape: thinking maps to reasoning and search / fetch map to their fragments; share rows use `message_id`, and orphan parents fall back to linear import.

## Privacy & limits

- The page itself is the embedded official web chat; this plugin never connects web quota to the local API.
- Web history is read through the official API. If that API fails, the import fails clearly and suggests a share link instead of silently scraping the page DOM.
- **Bulk `deepseek_data-*.zip`:** use the official experimental DeepSeek chat import plugin; this plugin does not provide account-wide batch export / import.
- No account-wide scraping; only the current conversation or a share link you provide is handled.
- Related preview / import details live in [Features](./features.en.md) and the source tests.
