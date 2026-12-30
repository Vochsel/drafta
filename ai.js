// The two ways an AI reaches Drafta: links it writes, and WebMCP tools it calls.
import { load, createDraft, suggestEdit, PLATFORMS } from './store.js'

const site = () => new URL('.', location.href).href

// #draft?platform=x&text=...&note=...&id=...
// With the id of a draft in this browser it adds a suggestion, otherwise it makes a new draft.
export function openLink() {
  if (!location.hash.startsWith('#draft?')) return null
  const link = Object.fromEntries(new URLSearchParams(location.hash.slice('#draft?'.length)))
  history.replaceState(null, '', location.pathname + location.search)
  const { drafts } = load()
  if (drafts.some(d => d.id === link.id)) return suggestEdit(link)
  if (!link.text?.trim()) throw new Error('That link has no post text.')
  const same = drafts.find(d => d.text === link.text.trim() && d.platform === (link.platform ?? 'x'))
  return same ?? createDraft(link)
}

export const promptFor = draft => `Review this ${PLATFORMS[draft.platform].label} post draft and suggest a better version. The limit is ${PLATFORMS[draft.platform].limit} characters.

<draft>
${draft.text}
</draft>

Give me the rewrite as a link I can click, with both values URL-encoded:
${site()}#draft?id=${draft.id}&platform=${draft.platform}&text=REWRITE&note=WHY_IN_ONE_LINE

More about these links: ${site()}llms.txt`

const string = description => ({ type: 'string', description })
const platform = { type: 'string', enum: Object.keys(PLATFORMS) }
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required })
const draftShape = object({
  id: string('Draft id'),
  platform,
  text: string('The post text'),
  length: { type: 'number', description: 'Length as the platform counts it' },
  limit: { type: 'number', description: 'Longest length the platform allows' },
})

const describe = ({ id, platform, text }) =>
  ({ id, platform, text, length: PLATFORMS[platform].count(text), limit: PLATFORMS[platform].limit })

const TOOLS = [
  {
    name: 'list_drafts',
    title: 'List drafts',
    description: 'Get every saved post draft with its id, platform, full text and length.',
    inputSchema: object({}),
    outputSchema: object({ drafts: { type: 'array', items: draftShape } }),
    readOnly: true,
    execute: () => ({ drafts: load().drafts.map(describe) }),
  },
  {
    name: 'create_draft',
    title: 'Create draft',
    description: 'Save a new post draft. It is only saved in Drafta, never published.',
    inputSchema: object({ platform, text: string('The post text, plain text with line breaks') }),
    outputSchema: draftShape,
    execute: ({ platform, text }) => {
      if (!text?.trim?.()) throw new Error('text is required.')
      return describe(createDraft({ platform, text }))
    },
  },
  {
    name: 'suggest_edit',
    title: 'Suggest edit',
    description: 'Suggest a rewrite of a draft, leave review feedback on it, or both. The user sees the changes and decides whether to use them, so the draft text does not change yet. Call it several times to offer alternatives.',
    inputSchema: object({
      id: string('Draft id from list_drafts'),
      text: string('The full rewritten post text'),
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
