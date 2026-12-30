import { load, update, createDraft, PLATFORMS } from './store.js'
import { openLink, promptFor, registerTools } from './ai.js'

const $ = selector => document.querySelector(selector)
const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

let selected = null
const current = data => data.drafts.find(d => d.id === selected)
const edit = change => update(data => {
  const draft = current(data)
  change(draft)
  draft.updated = Date.now()
})

function render() {
  const { drafts, profile } = load()
  drafts.sort((a, b) => b.updated - a.updated)
  if (!drafts.some(d => d.id === selected)) selected = drafts[0]?.id
  const draft = drafts.find(d => d.id === selected)

  $('#list').replaceChildren(...drafts.map(d => {
    const waiting = d.suggestions.length
    const button = el('button', { onclick: () => select(d.id) },
      el('strong', {}, d.text.trim().split('\n')[0] || 'Empty draft'),
      el('small', {}, PLATFORMS[d.platform].label + (waiting ? ` · ${waiting} suggestion${waiting > 1 ? 's' : ''}` : '')))
    if (d.id === selected) button.setAttribute('aria-current', 'true')
    return el('li', {}, button)
  }))

  $('#editor').hidden = !draft
  $('#empty').hidden = !!draft
  if (!draft) return

  const { limit, count } = PLATFORMS[draft.platform]
  $('#post').className = draft.platform
  for (const b of document.querySelectorAll('#platforms button')) b.setAttribute('aria-pressed', b.dataset.platform === draft.platform)
  for (const field of ['name', 'handle', 'headline']) setValue($('#' + field), profile[field] ?? '')
  $('#avatar').textContent = (profile.name ?? '').trim().slice(0, 1).toUpperCase()

  setValue($('#text'), draft.text)
  $('#text').placeholder = draft.platform === 'x' ? 'What’s happening?' : 'What do you want to talk about?'
  $('#mirror').replaceChildren(...highlight(draft.text), '\n')

  const length = count(draft.text)
  $('#count').textContent = `${length} / ${limit}`
  $('#count').className = length > limit ? 'over' : ''

  $('#suggestions').replaceChildren(...draft.suggestions.map(s => {
    const card = el('div', { className: 'suggestion' })
    if (s.note) card.append(el('p', { className: 'note' }, s.note))
    if (s.text) card.append(el('p', {}, ...diff(draft.text, s.text)), el('button', { onclick: () => accept(s) }, 'Use this'))
    card.append(el('button', { className: 'quiet', onclick: () => dismiss(s) }, s.text ? 'Dismiss' : 'Done'))
    return card
  }))
}

// Setting value moves the cursor, so leave it alone when nothing changed.
const setValue = (input, value) => { if (input.value !== value) input.value = value }

const highlight = text => text.split(/(https?:\/\/\S+|(?<![\p{L}\p{N}_&/])[#@][\p{L}\p{N}_]+)/u)
  .map((part, i) => i % 2 ? el('b', {}, part) : part)

// Word-level diff, by longest common subsequence.
function diff(before, after) {
  const a = before.match(/\s+|\S+/g) ?? [], b = after.match(/\s+|\S+/g) ?? []
  const common = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1])
  const out = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push(a[i++]); j++ }
    else if (j >= b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) out.push(el('del', {}, a[i++]))
    else out.push(el('ins', {}, b[j++]))
  }
  return out
}

function select(id) {
  selected = id
  render()
}

let toastTimer
function toast(message, undo) {
  const [text, button] = $('#toast').children
  text.textContent = message
  button.hidden = !undo
  button.onclick = () => { $('#toast').hidden = true; undo() }
  $('#toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('#toast').hidden = true }, undo ? 8000 : 3000)
}

// Puts one draft back exactly as it was, leaving other drafts alone.
const restore = draft => () => {
  update(data => { data.drafts = [...data.drafts.filter(d => d.id !== draft.id), draft] })
  select(draft.id)
}

function accept(suggestion) {
  const before = current(load())
  edit(draft => {
    draft.text = suggestion.text
    draft.suggestions = draft.suggestions.filter(s => s.id !== suggestion.id)
  })
  toast('Draft updated', restore(before))
}

function dismiss(suggestion) {
  update(data => {
    const draft = current(data)
    draft.suggestions = draft.suggestions.filter(s => s.id !== suggestion.id)
  })
}

const copy = async (text, message) => {
  try { await navigator.clipboard.writeText(text); toast(message) }
  catch { toast('The browser blocked copying') }
}

$('#new').onclick = () => {
  selected = createDraft({ platform: current(load())?.platform }).id
  render()
  $('#text').focus()
}
$('#platforms').onclick = ({ target }) => {
  if (target.dataset.platform) edit(draft => { draft.platform = target.dataset.platform })
}
$('#text').oninput = ({ target }) => edit(draft => { draft.text = target.value })
for (const field of ['name', 'handle', 'headline'])
  $('#' + field).oninput = ({ target }) => update(data => { data.profile[field] = target.value })
$('#copy').onclick = () => copy(current(load()).text, 'Post copied')
$('#copy-ai').onclick = () => copy(promptFor(current(load())), 'Copied. Paste it into your AI, then open the link it gives you.')
$('#delete').onclick = () => {
  const draft = current(load())
  update(data => { data.drafts = data.drafts.filter(d => d.id !== draft.id) })
  toast('Draft deleted', restore(draft))
}

function followLink() {
  try {
    const draft = openLink()
    if (draft) select(draft.id)
  } catch (error) { toast(error.message) }
}

addEventListener('drafta-change', render)
addEventListener('storage', render)
addEventListener('hashchange', followLink)
addEventListener('error', ({ error }) => { if (error?.name === 'QuotaExceededError') toast('Not saved: browser storage is full') })

render()
followLink()
registerTools()
