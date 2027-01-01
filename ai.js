// The two ways an AI reaches Drafta: links it writes, and WebMCP tools it calls.
import { load, createDraft, suggestEdit, content, variations, about, MAIN, PLATFORMS, GROUPS } from './store.js'
import { sequence, previous } from './sequence.js'
import { fileOf, dataUrl } from './files.js'
import { kindOf } from './media.js'
import { dayOf } from './dates.js'
import { nameOf, problems, skillFile, createSkill, findSkill } from './skills.js'

const site = () => new URL('.', location.href).href

// #draft?platform=x&text=...&title=...&to=...&note=...&after=...&id=...
// With the id of a draft in this browser it adds a suggestion, otherwise it makes a new draft.
// Returns the draft and the platform to show, or null when the address is not such a link.
export function openLink() {
  if (!location.hash.startsWith('#draft?')) return null
  const link = Object.fromEntries(new URLSearchParams(location.hash.slice('#draft?'.length)))
  history.replaceState(null, '', location.pathname + location.search)
  const { drafts } = load()
  if (drafts.some(d => d.id === link.id)) {
    const draft = suggestEdit(link)
    return { draft, platform: link.platform ?? MAIN }
  }
  if (!link.text?.trim() && !link.title?.trim()) throw new Error('That link has no text.')
  // The draft it should follow may be gone by now.
  if (!drafts.some(d => d.id === link.after)) delete link.after
  const same = drafts.find(d => d.platform === link.platform &&
    ['text', 'title', 'to'].every(k => (d[k] ?? '') === (link[k] ?? '').trim()))
  const draft = same ?? createDraft(link)
  return { draft, platform: draft.platform ?? MAIN }
}

export function promptFor(draft, platform) {
  const { label, limit, title: named, titleLimit } = about(platform)
  const shown = content(draft, platform)
  const isMain = platform === MAIN
  const title = isMain && !shown.title ? '' : named
  const limits = [limit && `The text limit is ${limit} characters.`, titleLimit && `The title limit is ${titleLimit}.`].filter(Boolean)
  // What went before it, so that a follow-up doesn't repeat it.
  const { drafts } = load(), steps = sequence(drafts, draft), step = steps.indexOf(draft)
  const earlier = steps.slice(0, step).map((d, i) => `<step number="${i + 1}">\n${content(d, platform).text}\n</step>`)
  const place = step > 0 ? `\n\nIt is step ${step + 1} of ${steps.length} in a sequence. These go out before it:\n${earlier.join('\n')}` : ''
  return `Review this ${isMain ? '' : label + ' '}draft and suggest a better version. ${isMain ? 'Use plain text.' : limits.join(' ')}${place}

<draft>
${title ? `${title}: ${shown.title}\n\n` : ''}${shown.text}
</draft>

Give me the rewrite as a link I can click, with every value URL-encoded:
${site()}#draft?id=${draft.id}${isMain ? '' : `&platform=${platform}`}${title ? `&title=NEW_${title.toUpperCase()}` : ''}&text=REWRITE&note=WHY_IN_ONE_LINE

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
  hasVideo: { type: 'boolean' },
}
const always = ['text', 'length', 'hasImage', 'hasVideo']
const draftShape = object({
  id: string('Draft id'),
  name: string('What the user calls this draft. It is not part of the post.'),
  postDate: string('When the user plans to post it, in their own time zone, such as 2027-01-05 or 2027-01-05T09:00. Drafta itself never posts.'),
  postedOn: string('The day the user marked it as posted, such as 2027-01-05. Left out for a draft that is not posted yet.'),
  platforms: { type: 'array', items: { type: 'string', enum: Object.keys(GROUPS) }, description: 'The platforms the user picked to post this on. Left out when they did not pick any in particular.' },
  after: string('Id of the draft this one follows up, when it is part of a sequence'),
  ...shown,
  platform: { ...platform, description: 'What the draft was started for, if anything in particular' },
  variations: {
    type: 'array',
    description: 'Platforms where this draft has its own wording, image or video. Every other platform uses the main version above.',
    items: object(shown, ['platform', ...always]),
  },
}, ['id', ...always, 'variations'])

function describe(draft) {
  const describeAs = (platform, shownAs = platform) => {
    const { title, to, text, image } = content(draft, shownAs)
    const { count, limit } = about(platform ?? MAIN)
    return { platform, title: title || undefined, to: to || undefined, text, length: count(text), limit, hasImage: kindOf(image) === 'image', hasVideo: kindOf(image) === 'video' }
  }
  return JSON.parse(JSON.stringify({ id: draft.id, name: draft.name?.trim() || undefined, postDate: draft.date, postedOn: draft.posted && dayOf(draft.posted), platforms: draft.platforms, after: previous(load().drafts, draft)?.id, ...describeAs(draft.platform, MAIN), variations: variations(draft).map(p => describeAs(p)) }))
}

const skillShape = object({
  id: string('Skill id'),
  name: string('Skill name in the Agent Skills format'),
  description: string('What the skill does and when to use it'),
  files: { type: 'array', items: string('Path of a file that comes with the skill') },
})

const describeSkill = skill => ({
  id: skill.id, name: nameOf(skill), description: skill.description.trim(), files: skill.files.map(f => f.path),
})

async function readSkill({ id, file }) {
  const skill = findSkill(id)
  if (!skill) throw new Error(`No skill with id "${id}" in this browser.`)
  const path = file?.replace(/^\.?\//, '') || 'SKILL.md'
  if (path === 'SKILL.md') return { path, content: skillFile(skill) }
  const found = skill.files.find(f => f.path === path)
  if (!found) throw new Error(`That skill has no file "${path}".`)
  return { path, content: found.data ? await dataUrl(fileOf(found.data).blob) : found.text }
}

function saveSkill({ name, description, instructions, files = [] }) {
  for (const [key, value] of Object.entries({ name, description, instructions }))
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${key} is required.`)
  if (!Array.isArray(files) || files.some(f => typeof f?.path !== 'string' || typeof f.text !== 'string')) throw new Error('Each file needs a path and text.')
  const skill = { title: name.trim(), description: description.trim(), body: instructions.trim(), links: [], files: files.map(({ path, text, note }) => ({ path, text, note: String(note ?? '') })) }
  const wrong = problems(skill)
  if (wrong.length) throw new Error(wrong.join(' '))
  return describeSkill(createSkill(skill))
}

const FIRST = 'Before writing, check list_skills for how this user wants things written, such as their tone of voice.'

const TOOLS = [
  {
    name: 'list_drafts',
    title: 'List drafts',
    description: 'Get every saved draft (social posts, videos and emails) with its id, platform, full text, length and per-platform variations. Posted ones are included, with postedOn.',
    inputSchema: object({}),
    outputSchema: object({ drafts: { type: 'array', items: draftShape } }),
    readOnly: true,
    execute: () => ({ drafts: load().drafts.map(describe) }),
  },
  {
    name: 'create_draft',
    title: 'Create draft',
    description: 'Save a new draft of a social post, video or email. It is only saved in Drafta, never published or sent. ' + FIRST,
    inputSchema: object({
      platform: { ...platform, description: 'What it is for. Leave it out for a draft that is meant for several.' },
      text: string('Post text, caption, video description or email body. Plain text with line breaks.'),
      title,
      to: string('Email recipients, for gmail and outlook'),
      name: string('Optional short name to find the draft by. It is not part of the post.'),
      after: string('Id of the draft that this one follows up. It goes right after that one in the sequence, on the same platform unless you give another. For a new sequence, make the first draft, then each next one with the id of the one before.'),
    }, ['text']),
    outputSchema: draftShape,
    execute: input => {
      if (!input.text?.trim?.()) throw new Error('text is required.')
      return describe(createDraft(input))
    },
  },
  {
    name: 'suggest_edit',
    title: 'Suggest edit',
    description: 'Suggest a rewrite of a draft, leave review feedback on it, or both. The user sees the changes and decides whether to use them, so the draft does not change yet. Call it several times to offer alternatives. ' + FIRST,
    inputSchema: object({
      id: string('Draft id from list_drafts'),
      platform: { ...platform, description: 'The platform to rewrite it for. That makes or changes a variation and leaves the main version alone. Leave it out to rewrite the main version, which every platform without a variation follows.' },
      text: string('The full rewritten text'),
      title: string('The rewritten YouTube title or email subject'),
      note: string('Feedback, or the reason for the rewrite, in a sentence or two'),
    }, ['id']),
    outputSchema: draftShape,
    execute: input => describe(suggestEdit(input)),
  },
  {
    name: 'list_skills',
    title: 'List skills',
    description: 'Get the skills this user wrote, such as their tone of voice, with what each is for. When one fits the task, read it with read_skill and follow it.',
    inputSchema: object({}),
    outputSchema: object({ skills: { type: 'array', items: skillShape } }),
    readOnly: true,
    execute: () => ({ skills: load().skills.filter(s => !problems(s).length).map(describeSkill) }),
  },
  {
    name: 'read_skill',
    title: 'Read skill',
    description: 'Get the instructions of a skill (its SKILL.md), or one of the files that come with it.',
    inputSchema: object({
      id: string('Skill id from list_skills'),
      file: string('Path of a file of the skill. Leave it out for the instructions.'),
    }, ['id']),
    outputSchema: object({ path: string('Path of the file'), content: string('Text of the file, or a data URL when it is an image or other binary file') }),
    readOnly: true,
    execute: readSkill,
  },
  {
    name: 'create_skill',
    title: 'Create skill',
    description: 'Save a new skill for this user when they ask for one, for example their tone of voice, worked out from their drafts. It cannot change a skill they already have.',
    inputSchema: object({
      name: string('Short name, such as Tone of voice'),
      description: string('What the skill does and when to use it, up to 1024 characters'),
      instructions: string('The instructions, in Markdown, without front matter'),
      files: {
        type: 'array',
        description: 'Longer reference texts, kept out of the instructions',
        items: object({ path: string('For example references/examples.md'), text: string('Text of the file'), note: string('What the file is for') }, ['path', 'text']),
      },
    }, ['name', 'description', 'instructions']),
    outputSchema: skillShape,
    execute: saveSkill,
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
