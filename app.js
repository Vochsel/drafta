import { load, update, createDraft, PLATFORMS } from './store.js'
import { openLink, promptFor, registerTools } from './ai.js'

const $ = selector => document.querySelector(selector)
const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

const FULL = 'Not saved: browser storage is full. Remove an image or an old draft.'
let selected = null
const current = data => data.drafts.find(d => d.id === selected)
const PROFILE = ['name', 'handle', 'headline']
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
      el('strong', {}, (d.title || d.text).trim().split('\n')[0] || 'Empty draft'),
      el('small', {}, PLATFORMS[d.platform].label + (waiting ? ` · ${waiting} suggestion${waiting > 1 ? 's' : ''}` : '')))
    if (d.id === selected) button.setAttribute('aria-current', 'true')
    return el('li', {}, button)
  }))

  renderProfile(profile)

  $('#editor').hidden = !draft
  $('#empty').hidden = !!draft
  if (!draft) return
  renderPost(draft, profile)

  $('#suggestions').replaceChildren(...draft.suggestions.map(s => {
    const card = el('div', { className: 'suggestion' })
    if (s.note) card.append(el('p', { className: 'note' }, s.note))
    if (s.title) card.append(el('p', { className: 'title' }, ...diff(draft.title ?? '', s.title)))
    if (s.text) card.append(el('p', {}, ...diff(draft.text, s.text)))
    const rewrite = s.title || s.text
    if (rewrite) card.append(el('button', { onclick: () => accept(s) }, 'Use this'))
    card.append(el('button', { className: 'quiet', onclick: () => dismiss(s) }, rewrite ? 'Dismiss' : 'Done'))
    return card
  }))
}

const pickProfile = profile => Object.fromEntries(PROFILE.map(field => [field, profile[field]]))

function fill(parent, values) {
  for (const input of parent.querySelectorAll('[data-field]')) {
    const value = values[input.dataset.field] ?? ''
    // Setting value moves the cursor, so leave it alone when nothing changed.
    if (input.value !== value) input.value = value
  }
}

function renderAvatars(parent, profile) {
  for (const avatar of parent.querySelectorAll('.avatar')) {
    avatar.style.backgroundImage = profile.avatar ? `url(${profile.avatar})` : ''
    avatar.textContent = profile.avatar ? '' : (profile.name || profile.handle || '').trim().slice(0, 1).toUpperCase()
  }
}

function renderProfile(profile) {
  renderAvatars($('#profile'), profile)
  renderAvatars($('#profile-dialog'), profile)
  fill($('#profile-dialog'), profile)
  $('#profile-name').textContent = profile.name?.trim() || 'Set up your profile'
  $('#photo').textContent = profile.avatar ? 'Change photo' : 'Add photo'
  $('#remove-photo').hidden = !profile.avatar
}

function openProfile(first) {
  $('#profile-title').textContent = first ? 'Welcome to Drafta' : 'Your profile'
  $('#profile-done').textContent = first ? 'Start drafting' : 'Done'
  $('#profile-dialog').showModal()
}

function renderPost(draft, profile) {
  const { limit, count, image, title, titleLimit } = PLATFORMS[draft.platform]
  const post = $('#post')
  if (post.className !== draft.platform) {
    post.className = draft.platform
    post.replaceChildren($('#t-' + draft.platform).content.cloneNode(true))
  }
  for (const b of $('#platforms').children) b.setAttribute('aria-pressed', b.dataset.platform === draft.platform)

  fill(post, { ...draft, ...pickProfile(profile) })
  for (const grow of post.querySelectorAll('.grow')) {
    const { value, dataset } = grow.querySelector('textarea')
    grow.querySelector('.mirror').replaceChildren(...(dataset.field === 'text' && !title ? highlight(value) : [value]), '\u200b')
  }
  for (const user of post.querySelectorAll('.user')) {
    user.textContent = profile.handle || 'handle'
    post.style.setProperty('--user', user.offsetWidth + 5 + 'px')
  }
  renderAvatars(post, profile)
  for (const media of post.querySelectorAll('.media')) {
    media.classList.toggle('empty', !draft.image)
    if (!draft.image) media.replaceChildren('Add image')
    else if (media.firstChild?.src !== draft.image) media.replaceChildren(el('img', { src: draft.image, alt: '' }))
  }
  markCut()

  $('#image').hidden = !image
  $('#image').textContent = draft.image ? 'Remove image' : 'Add image'

  const parts = [[count(draft.text), limit]]
  if (titleLimit) parts.unshift([(draft.title ?? '').length, titleLimit])
  $('#count').textContent = parts.map(([n, max]) => max ? `${n} / ${max}` : `${n}`).join('  ·  ')
  $('#count').className = parts.some(([n, max]) => n > max) ? 'over' : ''
}

// Feeds cut long text short. The cut shows while you are not editing.
function markCut() {
  for (const grow of document.querySelectorAll('.grow.clamp')) {
    const mirror = grow.querySelector('.mirror')
    grow.classList.toggle('cut', mirror.scrollHeight > mirror.clientHeight + 2)
    if (!grow.matches(':focus-within')) grow.querySelector('textarea').scrollTop = 0
  }
}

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
  // An open window covers the rest of the page, so the message goes inside it.
  ;($('dialog[open]') ?? document.body).append($('#toast'))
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
    if (suggestion.title) draft.title = suggestion.title
    if (suggestion.text) draft.text = suggestion.text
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
  $('#post [data-field=text]').focus()
}
$('#platforms').onclick = ({ target }) => {
  if (target.dataset.platform) edit(draft => { draft.platform = target.dataset.platform })
}
$('#platforms').append(...Object.entries(PLATFORMS).map(([id, { label }]) => {
  const button = el('button', {}, label)
  button.dataset.platform = id
  return button
}))

const typed = ({ target }) => {
  const field = target.dataset.field
  if (field === 'handle') target.value = target.value.replace(/^@/, '')
  if (PROFILE.includes(field)) update(data => { data.profile[field] = target.value })
  else edit(draft => { draft[field] = target.value })
}
const clicked = ({ target }) => {
  const button = target.closest('[data-pick]')
  if (button) pick(button.dataset.pick)
}
for (const area of [$('#post'), $('#profile-dialog')]) {
  area.addEventListener('input', typed)
  area.addEventListener('click', clicked)
}
$('#profile').onclick = () => openProfile(false)
$('#remove-photo').onclick = () => update(data => { delete data.profile.avatar })
// Closing it any way counts as an answer, so it only opens by itself once.
$('#profile-dialog').onclose = () => update(data => { data.profile.welcomed = true })
$('#post').addEventListener('focusin', markCut)
$('#post').addEventListener('focusout', () => setTimeout(markCut))

function pick(kind) {
  const file = $('#file')
  file.value = ''
  file.onchange = async () => {
    try {
      const image = await shrink(file.files[0], kind === 'avatar' ? 128 : 1080)
      if (kind === 'avatar') update(data => { data.profile.avatar = image })
      else edit(draft => { draft.image = image })
    } catch (error) {
      toast(error.name === 'QuotaExceededError' ? FULL : 'That file could not be read as an image')
    }
  }
  file.click()
}

// localStorage holds about 5 MB, so images are scaled down before saving.
async function shrink(file, size) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, size / Math.min(bitmap.width, bitmap.height))
  const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}

$('#image').onclick = () => {
  const before = current(load())
  if (!before.image) return pick('image')
  edit(draft => { delete draft.image })
  toast('Image removed', restore(before))
}
$('#copy').onclick = () => copy(current(load()).text, 'Text copied')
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
addEventListener('error', ({ error }) => { if (error?.name === 'QuotaExceededError') toast(FULL) })

// Handles were once saved with their @.
if (load().profile.handle?.startsWith('@')) update(data => { data.profile.handle = data.profile.handle.slice(1) })

render()
followLink()
registerTools()

const { profile } = load()
if (!profile.welcomed && !profile.name) openProfile(true)
