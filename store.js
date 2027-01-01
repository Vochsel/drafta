// Drafts live in this browser's localStorage and nowhere else.
// { profile, folded: [names of closed folders], order: [names of folders], platforms: [groups for new drafts], archive: whether posted drafts show, drafts: [draft], skills: [see skills.js] }
// draft: {
//   id, updated, name?,      only for the user, not part of the post
//   folder?,      a folder is only a name, and exists while a draft is in it
//   text, title, to, image,      the main version, which the Draft tab shows. image is an id, see files.js
//   rich?,        the main text with its formatting, see rich.js
//   date?,        when the user plans to post it, see dates.js
//   posted?,      when the user marked it as posted, which archives it
//   series?, step?,      which sequence it is in and where, see sequence.js
//   rank,         its place in the list, see order.js
//   platforms?: [group],      the platforms the user picked for it. Without, all of them show
//   platform?,    what the draft was started for, if anything
//   variants: { [platform]: { field: change } },      only what differs from the main version, see content()
//   versions: [{ id, saved, platform, text, rich, title, to, image, variants }],
//   suggestions: [{ id, platform?, title?, text?, note? }],      without a platform it is for the main version
// }
// Its mainFirst is set once suggestions work that way. Before, they named the platform the main version was for.

import { merge, isRewrite, newId } from './text.js'
import { openFiles } from './files.js'
import { record } from './history.js'
import { rankNew, topRank } from './order.js'
import { sequence, join, nextDate } from './sequence.js'

const KEY = 'drafta'
const BLOB = 'drafta-image-' // See files.js, which moves these out.
const length = text => text.length

// A platform with several post types lists each one here, under the same group.
// title is a video title or an email subject. A platform without a limit has no fixed one.
export const PLATFORMS = {
  x: { label: 'X', limit: 280, count: countX, image: true },
  // LinkedIn has no official link for a new post with text. This one is undocumented and carries no image.
  linkedin: { label: 'LinkedIn', limit: 3000, count: length, image: true, post: text => `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}` },
  facebook: { label: 'Facebook', limit: 63206, count: length, image: true },
  instagram: { label: 'Instagram post', group: 'instagram', type: 'Post', limit: 2200, count: length, image: true },
  'instagram-story': { label: 'Instagram story', group: 'instagram', type: 'Story', count: length, image: true },
  'instagram-reel': { label: 'Instagram reel', group: 'instagram', type: 'Reel', limit: 2200, count: length, image: true },
  youtube: { label: 'YouTube', limit: 5000, count: length, image: true, title: 'title', titleLimit: 100 },
  gmail: { label: 'Gmail', count: length, title: 'subject', to: true },
  outlook: { label: 'Outlook', count: length, title: 'subject', to: true },
}

// The main version, which every platform follows. It is shown like a platform but isn't one.
export const MAIN = 'draft'
const main = { label: 'Draft', count: length, image: true, title: 'title' }
export const about = platform => platform === MAIN ? main : PLATFORMS[platform]

// { [group]: { label, platforms } }, in order. Most groups are a single platform.
export const GROUPS = {}
for (const [id, { label, group = id }] of Object.entries(PLATFORMS)) {
  GROUPS[group] ??= { label, platforms: [] }
  GROUPS[group].platforms.push(id)
}
GROUPS.instagram.label = 'Instagram'
export const groupOf = platform => PLATFORMS[platform]?.group ?? platform

export const FIELDS = ['text', 'title', 'to', 'image']
const MERGED = ['text', 'title']

let saved = null, cached = null // The stored text, and what it parses to.

// The result is shared, so only change it inside update().
export function load() {
  const stored = localStorage.getItem(KEY)
  if (cached && stored === saved) return cached
  const data = JSON.parse(stored) ?? { profile: {}, drafts: [] }
  pieces = null
  data.folded ??= []
  data.skills ??= []
  for (const draft of data.drafts) {
    draft.variants ??= {}
    draft.versions ??= []
  }
  if (!data.mainFirst) {
    for (const draft of data.drafts) for (const s of draft.suggestions) if (s.platform === draft.platform) delete s.platform
    data.mainFirst = true
  }
  rankNew(data.drafts)
  if (data.images || data.drafts.some(d => d.image?.startsWith('data:'))) moveImages(data, stored)
  else saved = stored
  return cached = data
}

// Always starts from what is stored, because another tab may have changed it.
// Changes to drafts and skills can be undone, unless quiet. Those with the same key soon after each other count as one.
export function update(change, { key, quiet } = {}) {
  const data = load()
  const before = quiet ? null : pieces ?? cut(data), order = JSON.stringify(data.order)
  cached = null // Stays so if anything below fails.
  const result = change(data)
  data.folded = data.folded.filter(name => folders(data).includes(name))
  save(data)
  cached = data
  if (before) remember(before, pieces, key, order, JSON.stringify(data.order))
  dispatchEvent(new Event('drafta-change'))
  return result
}

// Every draft and skill as text, by id. Comparing those tells what a change did.
const LISTS = ['drafts', 'skills']
const cut = data => Object.fromEntries(LISTS.map(list => [list, new Map(data[list].map(item => [item.id, JSON.stringify(item)]))]))
let pieces = null // Belongs to the stored text.

function save(data) {
  const { drafts, skills, ...rest } = data
  const now = cut(data)
  const text = JSON.stringify(rest).slice(0, -1) + LISTS.map(list => `,"${list}":[${[...now[list].values()].join()}]`).join('') + '}'
  localStorage.setItem(KEY, text)
  saved = text
  pieces = now
}

function remember(before, after, key, orderBefore, orderAfter) {
  const changed = LISTS.flatMap(list => [...new Set([...before[list].keys(), ...after[list].keys()])]
    .filter(id => before[list].get(id) !== after[list].get(id))
    .map(id => ({ list, id, was: before[list].get(id), is: after[list].get(id) })))
  const moved = orderBefore !== orderAfter
  if (!changed.length && !moved) return
  const put = (side, order) => () => update(data => {
    if (moved) data.order = order && JSON.parse(order)
    for (const { list, id, [side]: text } of changed) {
      data[list] = data[list].filter(item => item.id !== id)
      if (!text) continue
      data[list].push(JSON.parse(text))
    }
  }, { quiet: true })
  record({ undo: put('was', orderBefore), redo: put('is', orderAfter), key: key && `${changed.map(c => c.id)} ${key}` })
}

const filesIn = item => (item.files
  ? item.files.map(file => file.data)
  : [item, ...item.versions].flatMap(({ image, variants }) => [image, ...Object.values(variants).map(variant => variant.image?.value)])
).filter(Boolean)

// Every file that something still refers to. The board has its own, see board.js.
function usedFiles() {
  const { items = [] } = JSON.parse(localStorage.getItem('drafta-board')) ?? {}
  const data = load()
  return new Set([...[...data.drafts, ...data.skills].flatMap(filesIn), ...items.map(item => item.image)])
}

// Images were once saved among the drafts. Those are removed first, as there may be no room for both.
function moveImages(data, before) {
  const images = data.images ?? {}
  delete data.images
  for (const draft of data.drafts) {
    if (!draft.image?.startsWith('data:')) continue
    const id = newId()
    images[id] = draft.image
    draft.image = id
  }
  try {
    save(data)
    for (const [id, url] of Object.entries(images)) localStorage.setItem(BLOB + id, url)
  } catch (error) {
    for (const id of Object.keys(images)) localStorage.removeItem(BLOB + id)
    localStorage.setItem(KEY, before)
    throw error
  }
}

// In the user's order. Those that were never moved come last, by name. Posted drafts remember theirs, but show apart.
export function folders(data) {
  const place = name => (data.order?.indexOf(name) + 1 || Infinity)
  return [...new Set(data.drafts.filter(d => !d.posted).map(d => d.folder).filter(Boolean))]
    .sort((a, b) => place(a) - place(b) || a.localeCompare(b, undefined, { numeric: true }))
}

export { newId }

// What a platform shows. A variation follows the main version except for its own changes:
// { value } replaces a field, and { base, text } is an edit of base, reapplied to the main text as that changes.
export function content(draft, platform = MAIN) {
  const shown = { platform, date: draft.date }
  for (const field of FIELDS) {
    const main = draft[field] ?? ''
    const own = platform === MAIN ? undefined : draft.variants[platform]?.[field]
    shown[field] = !own ? main : 'value' in own ? own.value : follow(own, main)
  }
  return shown
}

// Merging takes a while, and mostly nothing changed since the last time.
const followed = new WeakMap()
function follow(own, main) {
  let last = followed.get(own)
  if (last?.main !== main) followed.set(own, last = { main, text: merge(own.base, main, own.text) })
  return last.text
}

export function setField(draft, platform, field, value) {
  if (platform === MAIN) {
    draft[field] = value
    if (field === 'text') delete draft.rich
    return
  }
  const main = draft[field] ?? ''
  const { [field]: _, ...variant } = draft.variants[platform] ?? {}
  if (value !== main) variant[field] = MERGED.includes(field) ? { base: main, text: value } : { value }
  if (Object.keys(variant).length) draft.variants[platform] = variant
  else delete draft.variants[platform]
}

// The fields a platform shows differently from the main version.
export function differences(draft, platform) {
  if (!draft.variants[platform]) return []
  const main = content(draft), shown = content(draft, platform)
  const { title, to, image } = PLATFORMS[platform]
  return FIELDS.filter(field => ({ text: true, title, to, image })[field] && main[field] !== shown[field])
}

// Adds a platform to those picked for a draft, when it has something for it.
export function include(draft, platform) {
  const group = groupOf(platform)
  if (draft.platforms && PLATFORMS[platform] && !draft.platforms.includes(group)) draft.platforms = [...draft.platforms, group]
}

export const variations = draft =>
  Object.keys(PLATFORMS).filter(platform => differences(draft, platform).length)

// Whether a variation's text is so different that changes to the main text no longer reach it.
export function standsAlone(draft, platform) {
  const own = draft.variants[platform]?.text
  return !!own && isRewrite(own.base, own.text)
}

// Puts what a platform shows in the main version. Other platforms with a version of their own keep showing the same.
export function makeMain(draft, platform) {
  const shown = variations(draft).filter(p => p !== platform).map(p => content(draft, p))
  const { platform: _, date, ...fields } = content(draft, platform)
  Object.assign(draft, fields, { variants: {}, rich: undefined })
  for (const { platform: other, ...fields } of shown)
    for (const field of FIELDS) setField(draft, other, field, fields[field])
}

// A copy of everything a version keeps, always in the same order so that two can be compared.
function snapshot(draft) {
  const copy = { platform: draft.platform }
  for (const field of FIELDS) copy[field] = draft[field] ?? ''
  copy.rich = draft.rich
  copy.variants = {}
  for (const platform of Object.keys(PLATFORMS)) {
    const variant = draft.variants[platform]
    if (variant) copy.variants[platform] = Object.fromEntries(FIELDS.filter(f => variant[f]).map(f => [f, { ...variant[f] }]))
  }
  return copy
}

export const sameAs = (draft, version) => JSON.stringify(snapshot(draft)) === JSON.stringify(snapshot(version))

export function saveVersion(draft) {
  if (draft.versions.some(version => sameAs(draft, version))) return false
  draft.versions.push({ id: newId(), saved: Date.now(), ...snapshot(draft) })
  return true
}

// Keeps what it replaces as a version too, so restoring never loses anything.
export function restoreVersion(draft, id) {
  const version = draft.versions.find(v => v.id === id)
  saveVersion(draft)
  Object.assign(draft, snapshot(version))
}

// Keeps the named values that were given, as trimmed text.
function given(values, names) {
  const kept = {}
  for (const name of names) {
    const value = values[name]
    if (value == null) continue
    if (typeof value !== 'string') throw new Error(`${name} must be a string.`)
    if (value.trim()) kept[name] = value.trim()
  }
  return kept
}

function checkPlatform(platform) {
  if (!Object.hasOwn(PLATFORMS, platform)) throw new Error(`platform must be one of: ${Object.keys(PLATFORMS).join(', ')}.`)
}

// after is the id of the draft that the new one follows up.
export function createDraft({ platform, after, ...values } = {}) {
  if (platform != null) checkPlatform(platform)
  const { note, ...fields } = given(values, ['text', 'title', 'to', 'note', 'name'])
  return update(data => {
    const before = after == null ? null : data.drafts.find(d => d.id === after)
    if (before === undefined) throw new Error(`No draft with id "${after}" in this browser.`)
    if (before) {
      platform ??= before.platform
      if (PLATFORMS[platform]?.to) {
        // An email goes to the same people, as a reply.
        const { title, to } = content(before, platform)
        fields.to ??= to
        fields.title ??= title && (/^re:/i.test(title) ? title : `Re: ${title}`)
      }
    }
    const draft = {
      id: newId(), platform, text: '', ...fields, updated: Date.now(),
      variants: {}, versions: [], suggestions: note ? [{ id: newId(), note }] : [],
      rank: topRank(data.drafts), platforms: before ? before.platforms : data.platforms,
    }
    include(draft, platform)
    if (before) {
      draft.date = nextDate(data.drafts, before)
      join(data.drafts, draft, before, sequence(data.drafts, before).indexOf(before) + 1)
    }
    data.drafts.push(draft)
    return draft
  })
}

export function suggestEdit({ id, platform, ...values } = {}) {
  if (platform != null) checkPlatform(platform)
  const suggestion = given(values, ['text', 'title', 'note'])
  if (!Object.keys(suggestion).length) throw new Error('Give a rewritten text or title, a note, or several of these.')
  return update(data => {
    const draft = data.drafts.find(d => d.id === id)
    if (!draft) throw new Error(`No draft with id "${id}" in this browser.`)
    if (platform != null) suggestion.platform = platform
    const same = draft.suggestions.some(s => ['text', 'title', 'note'].every(k => s[k] === suggestion[k]) &&
      s.platform === suggestion.platform)
    if (!same) draft.suggestions.push({ id: newId(), ...suggestion })
    return draft
  })
}

// X counts a link as 23, and emoji and most non-Latin characters as 2.
function countX(text) {
  let total = 0
  const rest = text.normalize('NFC').replace(/https?:\/\/\S+/g, () => { total += 23; return '' })
  for (const { segment } of new Intl.Segmenter().segment(rest)) {
    if (/\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\u20E3/u.test(segment)) { total += 2; continue }
    for (const char of segment) {
      const c = char.codePointAt(0)
      total += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2
    }
  }
  return total
}

// Resolves once files can be shown. Everything else works without them.
export const ready = openFiles(usedFiles).catch(error => console.warn(error))
