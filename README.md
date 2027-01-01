# Drafta

Draft posts for X, LinkedIn, Facebook, Instagram (post, story, reel) and YouTube, and emails for Gmail and Outlook. You write in a plain editor or inside a copy of the real thing, and work on drafts with your own AI.

It is a static site with no build step, no login and no server. Drafts are kept in your browser's localStorage, so clearing site data deletes them. Images and videos are kept in the same browser's IndexedDB, which has far more room.

Click the title above a draft to name it. The name is only for you and never goes into the post. Without one, the list shows the first line.

## Images and videos

Add an image or video with the button under a draft, or paste or drop one on the page. A video plays when you click it. Large images are scaled down, and videos stay as they are. A platform can have its own image or video, like it can have its own words.

"Download" gives you the text, the image or video, or everything as a zip: the text, each platform's own version of it, and all images and videos. The button for the image can also copy it. Browsers don't allow copying a video.

## Post date

"Post date" above a draft sets the day, and a time if you like, that you plan to post it. The list shows it, and the previews show it the way each platform writes dates. It is only a plan: Drafta never posts anything.

## Follow-ups

"Add follow-up" makes a draft that goes out after the one you are on. The sequence then shows above the draft, in order, and together in the list.

- A follow-up starts on the same platform and in the same folder. An email keeps its recipients, and its subject as "Re: …".
- If the draft before it has a post date, the follow-up gets one three days later, or as long after it as the last two were apart. You can change it.
- Drag a step to move it, or drag a draft from the list onto the sequence to add it. Right-click has the same choices.
- Each step is a full draft, with its own versions and variations. Taking one out, or deleting one, leaves the others.

## Formatting

The Draft tab has bold, lists, links and so on, and takes Markdown as you type. Social posts are plain text, so there:

- Lists become lines that start with • or a number.
- A link shows its address after the words.
- Bold, italic, strikethrough, headings and quotes become plain words.

## Posting to LinkedIn

"Open in LinkedIn", on the LinkedIn tab, starts a new post there with your text in it. LinkedIn takes no image from a link and ignores pasted ones, so an image or video downloads at the same time, for you to add with LinkedIn's media button. Nothing is posted until you do it there. The link is not an official one, so the text is copied as well, in case it stops working. Texts too long for a link are only copied.

"Copy text" and Ctrl/Cmd+C keep blank lines when you paste into LinkedIn. To keep the bullets of a list, copy from the LinkedIn tab.

"Copy text" keeps the formatting when you copy from Draft, or from Gmail or Outlook while their text is the same as Draft. Using a suggested rewrite on Draft drops bold and the like, because suggestions are plain text.

## Variations and versions

The Draft tab holds the main version of a draft. Every platform shows the same thing until you change something there, and Drafta then keeps only that change as a variation. Later edits to Draft still reach it:

- Words the variation didn't change follow Draft.
- Where both changed the same words, the variation's wording stays.
- A variation that kept less than half of the words counts as a rewrite, and its text stops following.

"Save version" (or Ctrl/Cmd+S) keeps a copy of the draft with all its variations. Open one to compare it with the draft as it is now, or to restore it. Restoring first saves what it replaces.

## Platforms

The button at the end of the top bar picks which platforms a draft is for. Only those keep a tab, whether or not they have changes of their own, and the list shows their icons. New drafts start with what you picked last. Taking one away keeps its changes, for when you pick it again.

## Order and folders

Drag drafts and folders in the sidebar into any order. New drafts go on top, and nothing moves by itself. With the keyboard, Alt and the up and down arrows move the focused one. Dropping a draft between the steps of a sequence adds it there.

Folders are optional. Use the folder button beside a draft's name to put it in one, or drag drafts between folders in the sidebar. A folder disappears when its last draft leaves, and removing a folder keeps its drafts.

Right-click a draft or folder in the sidebar to rename, duplicate, move or delete it.

## Posted drafts

The "Mark posted" button beside a draft's name moves it to the archive, which is the "Posted" group at the end of the sidebar. You can also drag it there. Everything about it is kept. Press the button again, or drag it out, to bring it back to its place. In a sequence, each step is marked on its own.

## Board

The Board tab is a moodboard without edges. Click a draft in the list, or drag it over, and it becomes a card that looks like its platform. Cards follow their draft.

- Draw with the pen or highlighter, and add notes, stickers and pictures. You can also paste or drop a picture.
- Drawings and stickers on a card stick to it and move along.
- A draft in a sequence brings its follow-ups along, joined in order by a string that hangs and swings as you move them.
- Double-click a card to open its draft. Its toolbar changes which platform it is shown as.
- Scroll or drag to move around. Pinch, or scroll with Ctrl/Cmd, to zoom. The percentage shows everything again.
- Keys: V move, P pen, H highlighter, E eraser, N note, S stickers, Delete, and arrows to nudge.

## Undo

Ctrl/Cmd+Z undoes anything you did to drafts, skills and the board, in order, and takes you to where it happened. Shift+Ctrl/Cmd+Z does it again. The history lasts until you close or reload the page.

## Skills

A skill is something you want your AI to know every time, such as your tone of voice. You fill in a name, when to use it and the instructions, and can add links and files. Drafta turns that into a folder in the [Agent Skills](https://agentskills.io/specification) format.

- An AI that supports WebMCP finds your skills by itself while you have Drafta open.
- "Copy for AI" copies one, with its text files, to paste anywhere else.
- "Download" gives you a zip of the folder, to install in any app that takes Agent Skills.

## Colours

The palette button beside your profile changes Drafta's colours and switches between light, dark and your system's setting. The previews follow light and dark, but always keep the platform's own colours.

The same menu turns sounds off. Animations stop when your system asks for reduced motion.

## Updating the editor

`tiptap.js` is [Tiptap](tiptap-LICENSE.txt) in one file, so the site itself needs no build. It exports `Editor` and `generateHTML` from `@tiptap/core`, the default of `@tiptap/starter-kit` as `StarterKit`, `Placeholder` from `@tiptap/extensions`, `EditorState` from `@tiptap/pm/state` and `Slice` from `@tiptap/pm/model`. Put those exports in a file and run `esbuild in.js --bundle --minify --format=esm --outfile=tiptap.js`.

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
