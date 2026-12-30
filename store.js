// Drafts live in this browser's localStorage and nowhere else.
// draft: { id, platform, text, title, to, image, updated, suggestions: [{ id, title?, text?, note? }] }

const KEY = 'drafta'
const length = text => text.length

// title is a video title or an email subject. A platform without a limit has no fixed one.
export const PLATFORMS = {
  x: { label: 'X', limit: 280, count: countX, image: true },
  linkedin: { label: 'LinkedIn', limit: 3000, count: length, image: true },
  facebook: { label: 'Facebook', limit: 63206, count: length, image: true },
  instagram: { label: 'Instagram', limit: 2200, count: length, image: true },
  'instagram-story': { label: 'Story', count: length, image: true },
  'instagram-reel': { label: 'Reel', limit: 2200, count: length, image: true },
  youtube: { label: 'YouTube', limit: 5000, count: length, image: true, title: 'title', titleLimit: 100 },
  gmail: { label: 'Gmail', count: length, title: 'subject', to: true },
  outlook: { label: 'Outlook', count: length, title: 'subject', to: true },
}

export const load = () => JSON.parse(localStorage.getItem(KEY)) ?? { profile: {}, drafts: [] }

// Always starts from what is stored, because another tab may have changed it.
export function update(change) {
  const data = load()
  const result = change(data)
  localStorage.setItem(KEY, JSON.stringify(data))
  dispatchEvent(new Event('drafta-change'))
  return result
}

const newId = () => crypto.getRandomValues(new Uint32Array(1))[0].toString(36)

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

export function createDraft({ platform = 'x', ...values } = {}) {
  if (!Object.hasOwn(PLATFORMS, platform)) throw new Error(`platform must be one of: ${Object.keys(PLATFORMS).join(', ')}.`)
  const { note, ...content } = given(values, ['text', 'title', 'to', 'note'])
  return update(data => {
    const draft = { id: newId(), platform, text: '', ...content, updated: Date.now(), suggestions: note ? [{ id: newId(), note }] : [] }
    data.drafts.push(draft)
    return draft
  })
}

export function suggestEdit({ id, ...values } = {}) {
  const suggestion = given(values, ['text', 'title', 'note'])
  if (!Object.keys(suggestion).length) throw new Error('Give a rewritten text or title, a note, or several of these.')
  return update(data => {
    const draft = data.drafts.find(d => d.id === id)
    if (!draft) throw new Error(`No draft with id "${id}" in this browser.`)
    const same = draft.suggestions.some(s => ['text', 'title', 'note'].every(k => s[k] === suggestion[k]))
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
