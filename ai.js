// The two ways an AI reaches Drafta: links it writes, and WebMCP tools it calls.
import { load, createDraft, suggestEdit, content, variations, PLATFORMS } from './store.js'

const site = () => new URL('.', location.href).href

// #draft?platform=x&text=...&title=...&to=...&note=...&id=...
// With the id of a draft in this browser it adds a suggestion, otherwise it makes a new draft.
// Returns the draft and the platform to show, or null when the address is not such a link.
export function openLink() {
  if (!location.hash.startsWith('#draft?')) return null
  const link = Object.fromEntries(new URLSearchParams(location.hash.slice('#draft?'.length)))
  history.replaceState(null, '', location.pathname + location.search)
  const { drafts } = load()
  if (drafts.some(d => d.id === link.id)) {
    const draft = suggestEdit(link)
    return { draft, platform: link.platform ?? draft.platform }
  }
  if (!link.text?.trim() && !link.title?.trim()) throw new Error('That link has no text.')
  const same = drafts.find(d => d.platform === (link.platform ?? 'x') &&
    ['text', 'title', 'to'].every(k => (d[k] ?? '') === (link[k] ?? '').trim()))
  const draft = same ?? createDraft(link)
  return { draft, platform: draft.platform }
}

export function promptFor(draft, platform) {
  const { label, limit, title, titleLimit } = PLATFORMS[platform]
  const shown = content(draft, platform)
  const limits = [limit && `The text limit is ${limit} characters.`, titleLimit && `The title limit is ${titleLimit}.`].filter(Boolean)
  return `Review this ${label} draft and suggest a better version. ${limits.join(' ')}

<draft>
${title ? `${title}: ${shown.title}\n\n` : ''}${shown.text}
</draft>

Give me the rewrite as a link I can click, with every value URL-encoded:
${site()}#draft?id=${draft.id}&platform=${platform}${title ? `&title=NEW_${title.toUpperCase()}` : ''}&text=REWRITE&note=WHY_IN_ONE_LINE

More about these links: ${site()}llms.txt`
}

const string = description => ({ type: 'string', description })
const platform = {
  type: 'string',
  enum: Object.keys(PLATFORMS),
  description: 'instagram is a feed post. gmail and outlook are emails.',
}
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required })
const title = string('YouTube video title, or email subject. Other platforms do not show it.')
const shown = {
  platform,
  title,
  to: string('Email recipients'),
  text: string('Post text, caption, video description or email body'),
  length: { type: 'number', description: 'Length of text as the platform counts it' },
  limit: { type: 'number', description: 'Longest text the platform allows' },
  hasImage: { type: 'boolean' },
}
const always = ['platform', 'text', 'length', 'hasImage']
const draftShape = object({
  id: string('Draft id'),
  ...shown,
  variations: {
    type: 'array',
    description: 'Platforms where this draft has its own wording or image. Every other platform uses the main version above.',
    items: object(shown, always),
  },
}, ['id', ...always, 'variations'])

function describe(draft) {
  const about = platform => {
    const { title, to, text, image } = content(draft, platform)
    const { count, limit } = PLATFORMS[platform]
    return { platform, title: title || undefined, to: to || undefined, text, length: count(text), limit, hasImage: !!image }
  }
  return JSON.parse(JSON.stringify({ id: draft.id, ...about(draft.platform), variations: variations(draft).map(about) }))
}

const TOOLS = [
  {
    name: 'list_drafts',
    title: 'List drafts',
    description: 'Get every saved draft (social posts, videos and emails) with its id, platform, full text, length and per-platform variations.',
    inputSchema: object({}),
    outputSchema: object({ drafts: { type: 'array', items: draftShape } }),
    readOnly: true,
    execute: () => ({ drafts: load().drafts.map(describe) }),
  },
  {
    name: 'create_draft',
    title: 'Create draft',
    description: 'Save a new draft of a social post, video or email. It is only saved in Drafta, never published or sent.',
    inputSchema: object({
      platform,
      text: string('Post text, caption, video description or email body. Plain text with line breaks.'),
      title,
      to: string('Email recipients, for gmail and outlook'),
    }, ['platform', 'text']),
    outputSchema: draftShape,
    execute: input => {
      if (!input.text?.trim?.()) throw new Error('text is required.')
      return describe(createDraft(input))
    },
  },
  {
    name: 'suggest_edit',
    title: 'Suggest edit',
    description: 'Suggest a rewrite of a draft, leave review feedback on it, or both. The user sees the changes and decides whether to use them, so the draft does not change yet. Call it several times to offer alternatives.',
    inputSchema: object({
      id: string('Draft id from list_drafts'),
      platform: { ...platform, description: 'The platform to rewrite it for. Another platform than the main one makes or changes a variation, and leaves the main version alone. Defaults to the main one.' },
      text: string('The full rewritten text'),
      title: string('The rewritten YouTube title or email subject'),
      note: string('Feedback, or the reason for the rewrite, in a sentence or two'),
    }, ['id']),
    outputSchema: draftShape,
    execute: input => describe(suggestEdit(input)),
  },
]

// Browsers offer WebMCP on document.modelContext today; the newest spec moves it to window.toolManager.
export function registerTools() {
  const failed = error => console.warn('WebMCP tool not registered:', error)
  for (const { readOnly = false, execute, name, ...about } of TOOLS) {
    const run = async input => execute(input)
    try {
      if (document.modelContext?.registerTool) {
        document.modelContext.registerTool({ name, execute: run, ...about, annotations: { readOnlyHint: readOnly } })?.catch(failed)
      } else {
        window.toolManager?.registerTool({
          name,
          execute: run,
          naturalLanguageProperties: { ...about, annotations: { effectHint: readOnly ? 'none' : 'modifies' } },
        })?.catch(failed)
      }
    } catch (error) { failed(error) }
  }
}
