// Drafts live in this browser's localStorage and nowhere else.
// draft: { id, platform, text, updated, suggestions: [{ id, text?, note? }] }

const KEY = 'drafta'

export const PLATFORMS = {
  x: { label: 'X', limit: 280, count: countX },
  linkedin: { label: 'LinkedIn', limit: 3000, count: text => text.length },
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

const optionalText = (value, name) => {
  if (value == null) return ''
  if (typeof value !== 'string') throw new Error(`${name} must be a string.`)
  return value.trim()
}

export function createDraft({ platform = 'x', text, note } = {}) {
  if (!Object.hasOwn(PLATFORMS, platform)) throw new Error(`platform must be one of: ${Object.keys(PLATFORMS).join(', ')}.`)
  text = optionalText(text, 'text')
  note = optionalText(note, 'note')
  return update(data => {
    const draft = { id: newId(), platform, text, updated: Date.now(), suggestions: note ? [{ id: newId(), note }] : [] }
    data.drafts.push(draft)
    return draft
  })
}

export function suggestEdit({ id, text, note } = {}) {
  text = optionalText(text, 'text')
  note = optionalText(note, 'note')
  if (!text && !note) throw new Error('Give a rewritten text, a note, or both.')
  return update(data => {
    const draft = data.drafts.find(d => d.id === id)
    if (!draft) throw new Error(`No draft with id "${id}" in this browser.`)
    const same = draft.suggestions.some(s => (s.text ?? '') === text && (s.note ?? '') === note)
    if (!same) draft.suggestions.push({ id: newId(), ...(text && { text }), ...(note && { note }) })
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
