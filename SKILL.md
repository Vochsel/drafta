---
name: drafta
description: Save drafts of social posts, YouTube videos and emails to Drafta, or suggest edits to them. Use when the user asks to draft, rewrite or review a post for X (Twitter), LinkedIn, Facebook, Instagram or YouTube, or an email for Gmail or Outlook, or pastes a draft from Drafta.
---

# Drafta

Drafta keeps drafts in the user's own browser and shows each one as it will look on its platform. Write the draft, then give the user a link that opens it in Drafta. Opening a link never publishes or sends anything.

## New draft

    https://drafta.vochsel.com/#draft?platform=x&text=Hello%20world

- `platform`: what it is for, one of the values below. Leave it out for a draft that is meant for several.
- `text`: the post, caption, video description or email body, as plain text. Needed for a new draft.
- `title`: the YouTube title or the email subject. Other platforms do not show it.
- `to`: email recipients, for `gmail` and `outlook`.
- `name`: optional short name for a new draft, to find it by. It is not part of the post.
- `after`: optional, for a follow-up. The id of the draft it follows, which the user gives you when they paste that draft from Drafta. The new draft goes right after it in the sequence.
- `note`: optional feedback, or the reason for an edit, in a sentence or two.

| platform | What it is | Text limit |
|---|---|---|
| `x` | X post | 280 |
| `linkedin` | LinkedIn post | 3000 |
| `facebook` | Facebook post | 63206 |
| `instagram` | Instagram feed caption | 2200 |
| `instagram-story` | Text on an Instagram story | keep it short |
| `instagram-reel` | Instagram reel caption | 2200 |
| `youtube` | YouTube title and description | 5000, title 100 |
| `gmail`, `outlook` | Email | none |

## Edit to an existing draft

When the user pastes a draft from Drafta, it comes with an `id`. Use the address from that message:

    https://drafta.vochsel.com/#draft?id=ID&platform=linkedin&text=REWRITE&note=WHY

Leave out `platform` to rewrite the main version, or give one to change only what that platform shows. The user sees the changes beside the original and decides whether to use them. Send `note` without `text` to give feedback only.

## The same draft on several platforms

A draft has one main version, and every platform shows it unless it has a variation: its own wording, title or image. To adapt a draft, give one link per platform, each with the draft's `id` and that `platform`. Keep the main wording where it already works, because later edits to the main version carry over to the parts a variation did not change.

## Rules

- URL-encode every value: space `%20`, line break `%0A`, `&` `%26`, `#` `%23`, `+` `%2B`, `%` `%25`. If you can run code, use `encodeURIComponent`.
- Give each link as a clickable Markdown link, one per draft, platform or alternative.
- Links cannot carry images or videos. The user adds those in Drafta.
- You cannot read drafts by fetching the site. Ask the user to press "Copy for AI" and paste the result.
- If you are operating the user's browser and the page offers the WebMCP tools `list_drafts`, `create_draft` and `suggest_edit`, use those instead of links. The user may have written skills there, such as their tone of voice: before writing, call `list_skills`, then `read_skill` for each one that fits, and follow it.
