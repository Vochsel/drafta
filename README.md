# Drafta

Draft posts for X, LinkedIn, Facebook, Instagram (post, story, reel) and YouTube, and emails for Gmail and Outlook. You write inside a copy of the real thing, and work on drafts with your own AI.

It is a static site with no build step, no login and no server. Drafts are kept in your browser's localStorage, so clearing site data deletes them. That holds about 5 MB, so images are scaled down before saving.

## Run it

    python3 -m http.server 8000

Then open http://localhost:8000.

## Use it with AI

**Links, with any AI.** Press "Copy for AI", paste into a chat, and open the link you get back. It shows up as a suggestion you can use or dismiss. An AI can also write a link that adds a new draft. [llms.txt](llms.txt) explains the format, and [SKILL.md](SKILL.md) is the same thing as an installable skill.

**WebMCP, with an AI in your browser.** The page offers three tools: `list_drafts`, `create_draft` and `suggest_edit`.

- **ChatGPT desktop app:** open Drafta in its built-in browser. [WebMCP is supported there](https://learn.chatgpt.com/docs/webmcp).
- **Chrome:** turn on `chrome://flags/#enable-webmcp-testing`. To make it work without the flag, register the site for Chrome's WebMCP origin trial and add the token to `index.html`. You also need an agent that uses WebMCP.
- **Anything else:** use links.

Each browser keeps its own drafts, so ones you wrote in Chrome don't show up in the ChatGPT app's browser.

## Hosting

The site is hosted on Vercel at https://drafta.vochsel.com. Any static host works, but `llms.txt` and `SKILL.md` name that address, so change it there if the site moves.

The YouTube and Gmail previews use [Roboto](roboto-LICENSE.txt), under the SIL Open Font License.
