// The two ways an AI reaches Drafta: links it writes, and WebMCP tools it calls.
import { load, createDraft, suggestEdit, PLATFORMS } from './store.js'

const site = () => new URL('.', location.href).href

// #draft?platform=x&text=...&title=...&to=...&note=...&id=...
// With the id of a draft in this browser it adds a suggestion, otherwise it makes a new draft.
export function openLink() {
  if (!location.hash.startsWith('#draft?')) return null
  const link = Object.fromEntries(new URLSearchParams(location.hash.slice('#draft?'.length)))
  history.replaceState(null, '', location.pathname + location.search)
  const { drafts } = load()
  if (drafts.some(d => d.id === link.id)) return suggestEdit(link)
  if (!link.text?.trim() && !link.title?.trim()) throw new Error('That link has no text.')
  const same = drafts.find(d => d.platform === (link.platform ?? 'x') &&
    ['text', 'title', 'to'].every(k => (d[k] ?? '') === (link[k] ?? '').trim()))
  return same ?? createDraft(link)
}

export function promptFor(draft) {
  const { label, limit, title, titleLimit } = PLATFORMS[draft.platform]
  const limits = [limit && `The text limit is ${limit} characters.`, titleLimit && `The title limit is ${titleLimit}.`].filter(Boolean)
  return `Review this ${label} draft and suggest a better version. ${limits.join(' ')}

<draft>
${title ? `${title}: ${draft.title ?? ''}\n\n` : ''}${draft.text}
</draft>

Give me the rewrite as a link I can click, with every value URL-encoded:
${site()}#draft?id=${draft.id}&platform=${draft.platform}${title ? `&title=NEW_${title.toUpperCase()}` : ''}&text=REWRITE&note=WHY_IN_ONE_LINE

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
const draftShape = object({
  id: string('Draft id'),
  platform,
  title,
  to: string('Email recipients'),
  text: string('Post text, caption, video description or email body'),
  length: { type: 'number', description: 'Length of text as the platform counts it' },
  limit: { type: 'number', description: 'Longest text the platform allows' },
  hasImage: { type: 'boolean' },
}, ['id', 'platform', 'text', 'length', 'hasImage'])

function describe({ id, platform, title, to, text, image }) {
  const { count, limit } = PLATFORMS[platform]
  return JSON.parse(JSON.stringify({ id, platform, title, to, text, length: count(text), limit, hasImage: !!image }))
}

const TOOLS = [
  {
    name: 'list_drafts',
    title: 'List drafts',
    description: 'Get every saved draft (social posts, videos and emails) with its id, platform, full text and length.',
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
