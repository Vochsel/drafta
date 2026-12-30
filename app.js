import {
  load, update, createDraft, content, setField, addBlob, getBlob, backup, folders, variations, differences, standsAlone, makeMain,
  saveVersion, restoreVersion, sameAs, about, MAIN, PLATFORMS, GROUPS, FIELDS, groupOf,
} from './store.js'
import { openLink, promptFor, registerTools } from './ai.js'
import { diff } from './text.js'
import { $, el, icon, fill, toast, copy } from './dom.js'
import { renderWrite, onWrite, focusWrite, htmlOf } from './write.js'
import { play, enter, pop, shake, hop, glide, confetti, tick, reveal, soundOn, setSound } from './juice.js'
import { renderSkills, newSkill } from './skills-ui.js'

const DRAGGED = 'application/x-drafta'
const NEW = '/new'
const FULL = 'Not saved: browser storage is full. Remove an image or an old draft.'
let side = 'drafts' // Or skills.
let selected = null
let view = null // The platform being shown, or MAIN.
let leading = false // Whether a platform is being typed in while the main version was empty, so that it fills that.
const openVersions = new Set()
const label = platform => about(platform).label
const current = data => data.drafts.find(d => d.id === selected)
const PROFILE = ['name', 'handle', 'headline']
const edit = change => update(data => {
  const draft = current(data)
  change(draft)
  draft.updated = Date.now()
})

function render() {
  const data = load()
  const { profile } = data
  renderProfile(profile)
  for (const button of $('#sides').children) button.setAttribute('aria-pressed', button.dataset.side === side)
  glide($('#sides'))
  $('#new').textContent = side === 'skills' ? 'New skill' : 'New draft'
  for (const node of document.querySelectorAll('.drafts, .skills')) node.hidden = !node.classList.contains(side)
  if (side === 'skills') return renderSkills()

  const drafts = data.drafts.toSorted((a, b) => b.updated - a.updated)
  if (!drafts.some(d => d.id === selected)) { selected = drafts[0]?.id; view = null }
  const draft = drafts.find(d => d.id === selected)
  view ??= draft && isEmpty(draft) ? variations(draft)[0] ?? MAIN : MAIN

  renderList(data, drafts)

  $('#editor').hidden = !draft
  $('#empty').hidden = !!draft
  if (!draft) return
  const shown = content(draft, view)
  $('#draft-name').placeholder = firstLine(draft) || 'Name this draft'
  if ($('#draft-name').value !== (draft.name ?? '')) $('#draft-name').value = draft.name ?? ''
  renderPlatforms(draft)
  const isMain = view === MAIN
  $('#write').hidden = !isMain
  $('#post').hidden = isMain
  if (isMain) {
    const title = $('#write [data-field=title]')
    title.hidden = !shown.title && document.activeElement !== title
    fill($('#write'), shown)
    renderWrite(draft)
  } else renderPost(shown, profile)
  renderMedia($(isMain ? '#write' : '#post'), shown)
  renderCount(shown)
  const place = `${selected} ${view}`
  if (place !== shownPlace) {
    // Tabs come in from the side they are on.
    const tabs = [MAIN, ...Object.keys(PLATFORMS)], [id, was] = (shownPlace ?? '').split(' ')
    const x = id === selected ? Math.sign(tabs.indexOf(view) - tabs.indexOf(was)) * 18 : 0
    if (shownPlace) enter($(isMain ? '#write' : '#post'), { x, y: x ? 0 : 12 })
    shownPlace = place
  }

  $('#suggestions').replaceChildren(...draft.suggestions.map(s => {
    const card = el('div', { className: 'card' })
    const platform = s.platform ?? MAIN
    const before = content(draft, platform)
    if (platform !== view) card.append(el('p', { className: 'for' }, `For ${label(platform)}`))
    if (s.note) card.append(el('p', { className: 'note' }, s.note))
    if (s.title) card.append(el('p', { className: 'title' }, ...marked(before.title, s.title)))
    if (s.text) card.append(el('p', {}, ...marked(before.text, s.text)))
    const rewrite = s.title || s.text
    if (rewrite) card.append(el('button', { onclick: () => accept(s) }, 'Use this'))
    card.append(el('button', { className: 'quiet', onclick: () => dismiss(s) }, rewrite ? 'Dismiss' : 'Done'))
    return card
  }))

  $('#no-versions').hidden = draft.versions.length > 0
  $('#versions').replaceChildren(...draft.versions.toReversed().map(version => renderVersion(draft, version)))
}

// The first line stands in for a name until the user gives one.
const firstLine = draft => {
  const { title, text } = content(draft, isEmpty(draft) ? variations(draft)[0] : MAIN)
  return (title || text).trim().split('\n')[0].slice(0, 100)
}
const isEmpty = draft => !draft.title && !draft.text
const heading = draft => draft.name?.trim() || firstLine(draft)
const usedPlatforms = draft => [...new Set([draft.platform, ...variations(draft)])].filter(Boolean)
let drawnList, listed, shownPlace, wasOver = false

function renderList(data, drafts) {
  const item = draft => {
    const waiting = draft.suggestions.length
    const name = heading(draft) || 'Empty draft'
    const [main = el('span', {}, icon('i-doc')), ...others] = platformIcons(draft)
    const button = el('button', { onclick: () => select(draft.id), draggable: true, title: name },
      main, el('strong', {}, name), el('small', {}, ...others))
    if (waiting) {
      const text = `${waiting} suggestion${waiting > 1 ? 's' : ''}`
      const badge = el('span', { className: 'badge', title: text }, waiting)
      badge.setAttribute('role', 'img')
      badge.setAttribute('aria-label', text)
      button.append(badge)
    }
    button.dataset.key = draft.id
    button.ondragstart = ({ dataTransfer }) => {
      dataTransfer.setData(DRAGGED, draft.id)
      dataTransfer.effectAllowed = 'move'
    }
    if (draft.id === selected) button.setAttribute('aria-current', 'true')
    return el('li', {}, button)
  }
  const folder = name => {
    const inside = drafts.filter(d => d.folder === name)
    const closed = data.folded.includes(name)
    const toggle = el('button', { className: 'name', onclick: () => { play(closed ? 'open' : 'close'); fold(name, !closed) } },
      icon('i-down'), el('span', {}, name), el('small', {}, inside.length))
    toggle.setAttribute('aria-expanded', !closed)
    toggle.dataset.key = 'folder ' + name
    const change = el('button', { className: 'change', title: 'Rename or remove folder', onclick: () => openFolder(name) }, icon('i-edit'))
    change.setAttribute('aria-label', `Rename or remove ${name}`)
    const node = el('li', { className: 'folder' }, el('div', {}, toggle, change))
    // A closed folder still shows that the open draft is in it.
    node.classList.toggle('has-current', closed && inside.some(d => d.id === selected))
    node.dataset.folder = name
    if (!closed) node.append(el('ul', {}, ...inside.map(item)))
    return node
  }

  const now = drafts.find(d => d.id === selected)?.folder ?? ''
  const option = (text, value) => el('option', { value, textContent: text, selected: value === now })
  $('#folder').replaceChildren(option('No folder', ''), ...folders(data).map(name => option(name, name)), el('hr'), option('New folder…', NEW))

  // Rebuilt only when something in it changed, which typing mostly does not.
  const drawn = JSON.stringify([selected, data.folded, drafts.map(d => [d.id, d.folder, heading(d), usedPlatforms(d), d.suggestions.length])])
  if (drawn === drawnList) return
  drawnList = drawn
  const focused = $('#list').contains(document.activeElement) && document.activeElement.dataset.key
  $('#list').replaceChildren(...folders(data).map(folder), ...drafts.filter(d => !d.folder).map(item))
  $('#list > .folder + li:not(.folder)')?.classList.add('loose')
  const keys = [...$('#list').querySelectorAll('[data-key]')]
  if (listed) keys.filter(b => !listed.has(b.dataset.key)).forEach((b, i) => enter(b, { x: -10, y: 0, delay: Math.min(i, 8) * 25 }))
  listed = new Set(keys.map(b => b.dataset.key))
  if (focused) [...$('#list').querySelectorAll('button')].find(b => b.dataset.key === focused)?.focus()
}

const fold = (name, closed) => update(data => {
  data.folded = data.folded.filter(n => n !== name)
  if (closed) data.folded.push(name)
})

// Changes which folder some drafts are in, without counting as an edit of them.
function move(ids, name) {
  const before = new Map(load().drafts.map(d => [d.id, d.folder]))
  const put = folderOf => update(data => {
    for (const draft of data.drafts) if (ids.includes(draft.id)) draft.folder = folderOf(draft) || undefined
  })
  put(() => name)
  return () => put(draft => before.get(draft.id))
}

// Names a new folder for the selected draft, or changes the one given.
function openFolder(name) {
  $('#folder-title').textContent = name ? 'Folder' : 'New folder'
  $('#folder-save').textContent = name ? 'Rename' : 'Create'
  $('#folder-remove').hidden = !name
  const input = $('#folder-name'), dialog = $('#folder-dialog')
  input.value = name ?? ''
  const inside = () => name ? load().drafts.filter(d => d.folder === name).map(d => d.id) : [selected]
  dialog.returnValue = ''
  dialog.onclose = () => {
    if (dialog.returnValue === 'save' && input.value.trim()) {
      const closed = load().folded.includes(name)
      move(inside(), input.value.trim())
      if (closed) fold(input.value.trim(), true)
    } else if (dialog.returnValue === 'remove') toast('Folder removed. Its drafts are still here.', move(inside(), ''))
    else render()
  }
  dialog.showModal()
  input.select()
}

// One icon for each platform the draft is adapted for, the one it was started for first.
function platformIcons(draft) {
  return [...new Set(usedPlatforms(draft).map(groupOf))].map(group => el('span', { title: GROUPS[group].label }, icon('b-' + group)))
}

function renderPlatforms(draft) {
  const own = variations(draft)
  const mark = (button, pressed, platforms) => {
    const changed = platforms.some(p => own.includes(p))
    button.setAttribute('aria-pressed', pressed)
    button.classList.toggle('own', changed)
    button.title = changed ? `${button.textContent}: has its own changes` : button.textContent
  }
  const platforms = GROUPS[groupOf(view)]?.platforms ?? []
  for (const button of $('#platforms').children) mark(button, button.dataset.group === groupOf(view), GROUPS[button.dataset.group]?.platforms ?? [])
  $('#types').hidden = platforms.length < 2
  if ($('#types').children[0]?.dataset.platform !== platforms[0]) {
    $('#types').replaceChildren(...platforms.map(platform => {
      const button = el('button', {}, PLATFORMS[platform].type ?? '')
      button.dataset.platform = platform
      return button
    }))
  }
  for (const button of $('#types').children) mark(button, button.dataset.platform === view, [button.dataset.platform])
  glide($('#platforms'))
  glide($('#types'))
  const isMain = view === MAIN
  const changed = isMain ? [] : differences(draft, view).map(field => field === 'title' ? PLATFORMS[view].title : field === 'to' ? 'recipients' : field)
  $('#status').textContent = isMain ? 'Every platform follows this text.'
    : leading ? 'Also fills Draft, as that was empty.'
      : !changed.length ? `Same as Draft. Changes here stay on ${label(view)}.`
        : standsAlone(draft, view) ? 'Rewritten, so changes to Draft don’t carry over.'
          : `Own ${changed.join(' and ')}. The rest follows Draft.`
  $('#reset').hidden = isMain || !changed.length
  $('#make-main').hidden = isMain || !changed.length
}

function renderVersion(draft, version) {
  const now = sameAs(draft, version)
  const time = new Date(version.saved).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const body = el('div')
  // Comparing takes a moment on long text, so it waits until the version is opened.
  const compare = () => {
    const was = content(version, view), is = content(draft, view)
    const others = [MAIN, ...Object.keys(PLATFORMS)].filter(p => p !== view && [draft, version].some(v => p === MAIN || variations(v).includes(p)) &&
      FIELDS.some(field => content(version, p)[field] !== content(draft, p)[field]))
    const notes = [
      was.image !== is.image && (was.image ? is.image ? 'Has a different image.' : 'Has an image.' : 'Has no image.'),
      was.to !== is.to && `Recipients: ${was.to || 'none'}.`,
      others.length && `Also differs on ${others.map(label).join(', ')}.`,
    ].filter(Boolean)
    body.replaceChildren(
      ...about(view).title && (was.title || is.title) ? [el('p', { className: 'title' }, ...marked(is.title, was.title))] : [],
      el('p', {}, ...marked(is.text, was.text)),
      ...notes.length ? [el('p', { className: 'for' }, notes.join(' '))] : [],
      ...now ? [] : [el('button', { onclick: () => restoreTo(version) }, 'Restore')],
      el('button', { className: 'quiet', onclick: () => removeVersion(version) }, 'Delete'))
  }
  const card = el('details', { className: 'card', open: openVersions.has(version.id) },
    el('summary', {}, time, el('small', {}, now ? 'Current' : version.title || version.text)), body)
  if (card.open) compare()
  card.ontoggle = () => {
    if (card.open === openVersions.has(version.id)) return
    if (card.open) { openVersions.add(version.id); compare() }
    else openVersions.delete(version.id)
  }
  return card
}

const pickProfile = profile => Object.fromEntries(PROFILE.map(field => [field, profile[field]]))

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

function renderPost(shown, profile) {
  const { title } = PLATFORMS[shown.platform]
  const post = $('#post')
  if (post.className !== shown.platform) {
    post.className = shown.platform
    post.replaceChildren($('#t-' + shown.platform).content.cloneNode(true))
  }

  fill(post, { ...shown, ...pickProfile(profile) })
  for (const grow of post.querySelectorAll('.grow')) {
    const { value, dataset } = grow.querySelector('textarea')
    grow.querySelector('.mirror').replaceChildren(...(dataset.field === 'text' && !title ? highlight(value) : [value]), '\u200b')
  }
  for (const user of post.querySelectorAll('.user')) {
    user.textContent = profile.handle || 'handle'
    post.style.setProperty('--user', user.offsetWidth + 5 + 'px')
  }
  renderAvatars(post, profile)
}

function renderMedia(parent, shown) {
  const image = getBlob(shown.image)
  for (const media of parent.querySelectorAll('.media')) {
    media.classList.toggle('empty', !image)
    if (!image) media.replaceChildren('Add image')
    else if (media.firstChild?.src !== image) media.replaceChildren(el('img', { src: image, alt: '' }))
  }

  $('#image').hidden = !about(shown.platform).image
  $('#image span').textContent = image ? 'Remove image' : 'Add image'
}

function renderCount(shown) {
  const { limit, count, titleLimit } = about(shown.platform)
  const words = shown.text.match(/\S+/g)?.length ?? 0
  if (shown.platform === MAIN) {
    wasOver = false
    $('#count').textContent = `${words} word${words === 1 ? '' : 's'}  ·  ${count(shown.text)} characters`
    $('#count').className = ''
    return
  }
  const parts = [[count(shown.text), limit]]
  if (titleLimit) parts.unshift([shown.title.length, titleLimit])
  $('#count').textContent = parts.map(([n, max]) => max ? `${n} / ${max}` : `${n}`).join('  ·  ')
  const over = parts.some(([n, max]) => n > max)
  $('#count').className = over ? 'over' : ''
  if (over && !wasOver) { shake($('#count')); play('over') }
  wasOver = over
}

const highlight = text => text.split(/(https?:\/\/\S+|(?<![\p{L}\p{N}_&/])[#@][\p{L}\p{N}_]+)/u)
  .map((part, i) => i % 2 ? el('b', {}, part) : part)

const marked = (before, after) =>
  diff(before, after).map(({ type, text }) => type === 'same' ? text : el(type, {}, text))

function select(id, platform = null) {
  side = 'drafts'
  selected = id
  view = platform
  leading = false
  render()
  $('#list [aria-current]')?.scrollIntoView({ block: 'nearest' })
}

// Remembers a draft as it is now. Calling the result puts it back, leaving other drafts alone.
function undo() {
  const id = selected, platform = view, putBack = backup(current(load()))
  return () => {
    putBack()
    select(id, platform)
  }
}

function accept(suggestion) {
  const back = undo()
  edit(draft => {
    const platform = suggestion.platform ?? MAIN
    if (suggestion.title) setField(draft, platform, 'title', suggestion.title)
    if (suggestion.text) setField(draft, platform, 'text', suggestion.text)
    draft.suggestions = draft.suggestions.filter(s => s.id !== suggestion.id)
    view = platform
  })
  play('save')
  hop()
  toast('Draft updated', back)
}

function restoreTo(version) {
  const back = undo()
  edit(draft => restoreVersion(draft, version.id))
  play('undo')
  toast('Version restored', back)
}

function removeVersion(version) {
  const back = undo()
  update(data => {
    const draft = current(data)
    draft.versions = draft.versions.filter(v => v.id !== version.id)
  })
  play('remove')
  toast('Version deleted', back)
}

function dismiss(suggestion) {
  update(data => {
    const draft = current(data)
    draft.suggestions = draft.suggestions.filter(s => s.id !== suggestion.id)
  })
}

$('#sides').onclick = ({ target }) => {
  if (!target.dataset.side) return
  side = target.dataset.side
  render()
}
$('#new').onclick = () => side === 'skills' ? newSkill() : newDraft()
$('#first').onclick = () => newDraft()

function newDraft() {
  play('pop')
  hop()
  // An empty draft that is still around does the job.
  const empty = load().drafts.find(d => isBlank(d) && !d.folder && !d.versions.length && !d.suggestions.length)
  select(empty?.id ?? createDraft().id)
  focusWrite()
}
const isBlank = draft => !draft.name && !Object.keys(draft.variants).length && FIELDS.every(field => !draft[field])

function show(platform) {
  view = platform
  leading = false
  const draft = current(load())
  // Nothing written yet, so this also picks what the draft is for.
  if (isBlank(draft)) edit(d => { d.platform = platform === MAIN ? undefined : platform })
  else render()
}
$('#reset').onclick = () => {
  const back = undo()
  edit(draft => { delete draft.variants[view] })
  toast(`${label(view)} follows Draft again`, back)
}
$('#make-main').onclick = () => {
  const back = undo()
  const from = label(view)
  edit(draft => makeMain(draft, view))
  toast(`Draft now has the ${from} version`, back)
}
const saveNow = () => {
  let saved
  update(data => { saved = saveVersion(current(data)) })
  play(saved ? 'save' : 'tap')
  if (saved) { tick($('#save-version')); enter($('#versions .card'), { y: -10 }) }
  toast(saved ? 'Version saved' : 'This version is already saved')
}
$('#save-version').onclick = saveNow
addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 's') return
  event.preventDefault()
  if (side === 'drafts' && selected && !$('dialog[open]')) saveNow()
})
$('#platforms').onclick = ({ target }) => {
  const group = target.closest('button')?.dataset.group
  if (!group || group === groupOf(view)) return
  play([...$('#platforms').children].findIndex(b => b.dataset.group === group))
  pop(target.closest('button').querySelector('.icon'))
  if (group === MAIN) return show(MAIN)
  // Opens the post type already in use, if there is one.
  const { platforms } = GROUPS[group], draft = current(load())
  show(usedPlatforms(draft).find(p => platforms.includes(p)) ?? platforms[0])
}
$('#types').onclick = ({ target }) => { if (target.dataset.platform) show(target.dataset.platform) }
$('#platforms').append(...[[MAIN, about(MAIN)], ...Object.entries(GROUPS)].map(([group, { label }]) => {
  const button = el('button', {}, icon(group === MAIN ? 'i-edit' : 'b-' + group), el('span', {}, label))
  button.dataset.group = group
  return button
}))

const typed = ({ target }) => {
  const field = target.dataset.field
  if (!field) return
  if (field === 'handle') target.value = target.value.replace(/^@/, '')
  if (PROFILE.includes(field)) update(data => { data.profile[field] = target.value })
  else set(field, target.value)
}
// Starting a new draft on a platform fills the main version too, so that the other platforms get it.
function set(field, value) {
  if (view !== MAIN && isBlank(current(load()))) leading = true
  edit(draft => setField(draft, leading ? MAIN : view, field, value))
}
onWrite((text, rich) => edit(draft => {
  setField(draft, MAIN, 'text', text)
  if (rich) draft.rich = rich
}))
const clicked = ({ target }) => {
  const button = target.closest('[data-pick]')
  if (button) pick(button.dataset.pick)
}
for (const area of [$('#post'), $('#write'), $('#profile-dialog')]) {
  area.addEventListener('input', typed)
  area.addEventListener('click', clicked)
}
$('#folder').onchange = ({ target }) => {
  if (target.value === NEW) openFolder()
  else move([selected], target.value)
}

$('#folder-cancel').onclick = () => $('#folder-dialog').close()

// Dropping a draft on a folder, or on anything in it, moves it there. Anywhere else in the sidebar takes it out.
const sidebar = $('aside')
const dropMark = folder => {
  for (const node of sidebar.querySelectorAll('.drop')) node.classList.remove('drop')
  folder?.classList.add('drop')
}
sidebar.ondragover = event => {
  if (side !== 'drafts' || !event.dataTransfer.types.includes(DRAGGED)) return
  event.preventDefault()
  dropMark(event.target.closest('.folder') ?? $('#list'))
}
sidebar.ondragleave = ({ relatedTarget }) => { if (!sidebar.contains(relatedTarget)) dropMark() }
sidebar.ondragend = () => dropMark()
sidebar.ondrop = event => {
  const id = event.dataTransfer.getData(DRAGGED)
  if (!id) return
  event.preventDefault()
  dropMark()
  play('drop')
  move([id], event.target.closest('.folder')?.dataset.folder)
}

$('#draft-name').oninput = ({ target }) => edit(draft => { draft.name = target.value })
$('#profile').onclick = () => openProfile(false)
$('#remove-photo').onclick = () => update(data => { delete data.profile.avatar })
// Closing it any way counts as an answer, so it only opens by itself once.
$('#profile-dialog').onclose = () => update(data => { data.profile.welcomed = true })

function pick(kind) {
  const file = $('#file')
  file.value = ''
  file.onchange = () => useImage(file.files[0], kind)
  file.click()
}

async function useImage(file, kind) {
  try {
    const image = await shrink(file, kind === 'avatar' ? 128 : 1080)
    if (kind === 'avatar') update(data => { data.profile.avatar = image })
    else set('image', addBlob(image))
  } catch (error) {
    toast(error.name === 'QuotaExceededError' ? FULL : 'That file could not be read as an image')
  }
}

// An image can also be pasted, or dropped on the post.
const imageIn = transfer => about(view).image && [...transfer.files].find(file => file.type.startsWith('image/'))
const pasted = event => {
  const file = imageIn(event.clipboardData)
  // Copied rich text can carry a picture of itself, so text wins.
  if (!file || event.clipboardData.getData('text/plain')) return
  event.preventDefault()
  useImage(file, 'image')
}
for (const area of [$('#post'), $('#write')]) area.addEventListener('paste', pasted, true)
$('main').ondragover = event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }
$('main').ondrop = event => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  const file = side === 'drafts' && selected && imageIn(event.dataTransfer)
  if (file) useImage(file, 'image')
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

const shown = () => content(current(load()), view)
$('#image').onclick = () => {
  if (!shown().image) return pick('image')
  const back = undo()
  set('image', '')
  play('remove')
  toast('Image removed', back)
}
$('#copy').onclick = async () => {
  const draft = current(load())
  // Emails and documents can take the formatting. Social posts are plain text.
  const formatted = view === MAIN || about(view).to && shown().text === draft.text
  if (await copy(shown().text, 'Text copied', formatted && htmlOf(draft))) copied($('#copy'), true)
}
$('#copy-ai').onclick = async () => {
  if (await copy(promptFor(current(load()), view), 'Copied. Paste it into your AI, then open the link it gives you.')) copied($('#copy-ai'))
}
function copied(button, party) {
  play('copy')
  tick(button)
  hop()
  if (party) confetti(button)
}
addEventListener('drafta-undo', () => play('undo'))
$('#delete').onclick = () => {
  const back = undo()
  update(data => { data.drafts = data.drafts.filter(d => d.id !== selected) })
  play('remove')
  toast('Draft deleted', back)
}

function followLink() {
  try {
    const link = openLink()
    if (link) select(link.draft.id, link.platform)
  } catch (error) { toast(error.message) }
}

// The page's head applies the saved colours first. This keeps the menu and the browser's own bar in step.
function applyLook() {
  const [palette, mode] = (localStorage.getItem('drafta-look') ?? 'butter auto').split(' ')
  Object.assign(document.documentElement.dataset, { palette, mode })
  const { elements } = $('#look')
  elements.palette.value = palette
  elements.mode.value = mode
  const color = getComputedStyle($('aside')).backgroundColor
  for (const meta of document.querySelectorAll('[name=theme-color]')) meta.content = color
}

let pointer = {}
$('#look').addEventListener('pointerdown', ({ clientX: x, clientY: y }) => { pointer = { x, y } })
$('#look').addEventListener('keydown', () => { pointer = {} })
$('#sound').checked = soundOn()
$('#look').onchange = ({ target }) => {
  if (target.id === 'sound') return setSound(target.checked)
  play(target.name === 'palette' ? [...$('#look').elements.palette].indexOf(target) : 'tap')
  const { palette, mode } = $('#look').elements
  localStorage.setItem('drafta-look', `${palette.value} ${mode.value}`)
  reveal(applyLook, pointer)
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook)
addEventListener('storage', applyLook)
applyLook()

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
