---
name: drafta
description: Save social post drafts to Drafta, or suggest edits to them. Use when the user asks to draft, rewrite or review an X (Twitter) or LinkedIn post, or pastes a draft from Drafta.
---

# Drafta

Drafta keeps X and LinkedIn post drafts in the user's own browser. Write the post, then give the user a link that opens it in Drafta. Opening a link never publishes anything.

## New draft

    https://vochsel.github.io/drafta/#draft?platform=x&text=Hello%20world

- `platform`: `x` (280 characters) or `linkedin` (3000 characters).
- `text`: the full post, as plain text.
- `note`: optional comment for the user.

## Edit to an existing draft

When the user pastes a draft from Drafta, it comes with an `id`. Use the address from that message:

    https://vochsel.github.io/drafta/#draft?id=ID&platform=linkedin&text=REWRITE&note=WHY

The user sees the changes beside the original and decides whether to use them. Send `note` without `text` to give feedback only.

## Rules

- URL-encode every value: space `%20`, line break `%0A`, `&` `%26`, `#` `%23`, `+` `%2B`, `%` `%25`. If you can run code, use `encodeURIComponent`.
- Give each link as a clickable Markdown link, one per draft or alternative.
- You cannot read drafts by fetching the site. Ask the user to press "Copy for AI" and paste the result.
- If you are operating the user's browser and the page offers the WebMCP tools `list_drafts`, `create_draft` and `suggest_edit`, use those instead of links.
