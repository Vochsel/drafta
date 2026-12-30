# Drafta

Draft posts for X, LinkedIn, Facebook, Instagram (post, story, reel) and YouTube, and emails for Gmail and Outlook. You write inside a copy of the real thing, and work on drafts with your own AI.

It is a static site with no build step, no login and no server. Drafts are kept in your browser's localStorage, so clearing site data deletes them. That holds about 5 MB, so images are scaled down before saving. You can paste an image into a post or drop it on the page.

Click the title above a draft to name it. The name is only for you and never goes into the post. Without one, the list shows the first line.

## Variations and versions

Every draft has a main version. The other platforms show the same thing until you change something there, and Drafta then keeps only that change. Later edits to the main version still reach a variation:

- Words the variation didn't change follow the main version.
- Where both changed the same words, the variation's wording stays.
- A variation that kept less than half of the words counts as a rewrite, and its text stops following.

"Save version" (or Ctrl/Cmd+S) keeps a copy of the draft with all its variations. Open one to compare it with the draft as it is now, or to restore it. Restoring first saves what it replaces.

## Folders

Folders are optional. Use the folder button beside a draft's name to put it in one, or drag drafts between folders in the sidebar. A folder disappears when its last draft leaves, and removing a folder keeps its drafts.

## Skills

A skill is something you want your AI to know every time, such as your tone of voice. You fill in a name, when to use it and the instructions, and can add links and files. Drafta turns that into a folder in the [Agent Skills](https://agentskills.io/specification) format.

- An AI that supports WebMCP finds your skills by itself while you have Drafta open.
- "Copy for AI" copies one, with its text files, to paste anywhere else.
- "Download" gives you a zip of the folder, to install in any app that takes Agent Skills.

## Colours

The palette button beside your profile changes Drafta's colours and switches between light, dark and your system's setting. The previews follow light and dark, but always keep the platform's own colours.

## Run it

    python3 -m http.server 8000

Then open http://localhost:8000.

## Use it with AI

**Links, with any AI.** Press "Copy for AI", paste into a chat, and open the link you get back. It shows up as a suggestion you can use or dismiss. An AI can also write a link that adds a new draft. [llms.txt](llms.txt) explains the format, and [SKILL.md](SKILL.md) is the same thing as an installable skill.

**WebMCP, with an AI in your browser.** The page offers the tools `list_drafts`, `create_draft`, `suggest_edit`, `list_skills`, `read_skill` and `create_skill`.

- **ChatGPT desktop app:** open Drafta in its built-in browser. [WebMCP is supported there](https://learn.chatgpt.com/docs/webmcp).
- **Chrome:** turn on `chrome://flags/#enable-webmcp-testing`. To make it work without the flag, register the site for Chrome's WebMCP origin trial and add the token to `index.html`. You also need an agent that uses WebMCP.
- **Anything else:** use links.

Each browser keeps its own drafts, so ones you wrote in Chrome don't show up in the ChatGPT app's browser.

## Hosting

The site is hosted on Vercel at https://drafta.vochsel.com. Any static host works, but `llms.txt` and `SKILL.md` name that address, so change it there if the site moves.

Drafta itself is set in [Nunito](nunito-LICENSE.txt), and the YouTube and Gmail previews use [Roboto](roboto-LICENSE.txt), both under the SIL Open Font License. The platform icons come from [Simple Icons](https://simpleicons.org) (CC0) and are trademarks of their owners.
