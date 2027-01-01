import {
  load, update, createDraft, content, setField, folders, ready, variations, differences, standsAlone, makeMain, newId,
  saveVersion, restoreVersion, sameAs, about, MAIN, PLATFORMS, GROUPS, FIELDS, groupOf, include,
} from './store.js'
import { openLink, promptFor, registerTools } from './ai.js'
import { ordered, put, beside, after, first } from './order.js'
import { sequence, join, leave, together, daysBetween } from './sequence.js'
import { diff } from './text.js'
import { undo, redo, undoNext, setPlace } from './history.js'
import { openDates, shortDate, fullDate, dayOf } from './dates.js'
import { openMenu, menuPlace } from './menu.js'
import { $, el, icon, fill, toast, copy, FULL } from './dom.js'
import { kindOf, drawMedia, togglePlay, stopHidden, shrink, takeMedia, mediaIn, mediaActions, downloadMedia, downloadAll, downloadText } from './media.js'
import { drawPost, renderAvatars, PROFILE } from './preview.js'
import { renderWrite, onWrite, focusWrite, htmlOf, linesOf } from './write.js'
import { play, enter, slide, pop, shake, hop, glide, confetti, tick, reveal, soundOn, setSound } from './juice.js'
import { renderSkills, newSkill, selectedSkill, pickSkill } from './skills-ui.js'
import { renderBoard, placeDraft, placed, onOpen, DRAGGED } from './board.js'

let side = 'drafts' // Or board, or skills.
let selected = null
let view = null // The platform being shown, or MAIN.
let leading = false // Whether a platform is being typed in while the main version was empty, so that it fills that.
const openVersions = new Set()
const label = platform => about(platform).label
const current = data => data.drafts.find(d => d.id === selected)
const edit = (change, options) => update(data => {
  const draft = current(data)
  change(draft)
  draft.updated = Date.now()
}, options)

function render() {
  const data = load()
  const { profile } = data
  renderProfile(profile)
  for (const button of $('#sides').children) button.setAttribute('aria-pressed', button.dataset.side === side)
  glide($('#sides'))
  $('#new').textContent = side === 'skills' ? 'New skill' : 'New draft'
  for (const node of document.querySelectorAll('.drafts, .board, .skills')) node.hidden = !node.classList.contains(side)
  if (side === 'skills') return renderSkills()

  const drafts = ordered(data.drafts.filter(d => !d.posted))
  if (!current(data)) { selected = lastChanged(drafts)[0]?.id; view = null }
  const draft = current(data)
  view ??= draft && isEmpty(draft) ? variations(draft)[0] ?? MAIN : MAIN

  renderList(data, drafts)
  if (side === 'board') return renderBoard()

  $('#editor').hidden = !draft
  $('#empty').hidden = !!draft
  $('#empty h2').textContent = data.drafts.length ? 'Everything is posted' : 'No drafts yet'
  if (!draft) return
  const shown = content(draft, view)
  $('#draft-name').placeholder = firstLine(draft) || 'Name this draft'
  if ($('#draft-name').value !== (draft.name ?? '')) $('#draft-name').value = draft.name ?? ''
  $('#date span').textContent = draft.date ? fullDate(draft.date) : 'Post date'
  $('#date').classList.toggle('set', !!draft.date)
  $('#date').title = draft.date ? 'Change the post date' : 'Plan when to post this'
  $('#posted span').textContent = draft.posted ? `Posted ${shortDate(dayOf(draft.posted))}` : 'Mark posted'
  $('#posted').classList.toggle('set', !!draft.posted)
  $('#posted').title = draft.posted ? 'Move it back to your drafts' : 'Mark as posted and move it to the archive'
  renderSequence(data, draft)
  renderPlatforms(draft)
  const isMain = view === MAIN
  $('#write').hidden = !isMain
  $('#post').hidden = isMain
  if (isMain) {
    const title = $('#write [data-field=title]')
    title.hidden = !shown.title && document.activeElement !== title
    fill($('#write'), shown)
    renderWrite(draft)
  } else drawPost($('#post'), shown, profile)
  const kind = kindOf(shown.image)
  if (isMain) drawMedia($('#write .media'), shown.image, '')
  for (const media of document.querySelectorAll('#write .media, #post .media'))
    media.setAttribute('aria-label', kind === 'video' ? 'Play or pause the video' : kind ? 'Change the image' : 'Add an image or video')
  $('#image').hidden = !about(view).image
  const { label: site, post } = about(view)
  $('#open').hidden = !post
  $('#open span').textContent = `Open in ${site}`
  $('#open-hint').hidden = !post || !kind
  $('#open-hint').textContent = `${site} can’t take the ${kind} from here, so it downloads too. Add it there with the media button.`
  $('#image span').textContent = kind === 'video' ? 'Video' : kind ? 'Image' : 'Add image or video'
  $('#image').classList.toggle('has', !!kind)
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

const lastChanged = drafts => drafts.toSorted((a, b) => b.updated - a.updated)

// The first line stands in for a name until the user gives one.
const firstLine = draft => {
  const { title, text } = content(draft, isEmpty(draft) ? variations(draft)[0] : MAIN)
  // Replies all share a subject, so what they say tells them apart.
  return (/^re:/i.test(title) && text.trim() || title || text).trim().split('\n')[0].slice(0, 100)
}
const isEmpty = draft => !draft.title && !draft.text
const heading = draft => draft.name?.trim() || firstLine(draft)
const nameFor = (draft, step) => heading(draft) || (step > 0 ? 'Empty follow-up' : 'Empty draft')
const usedPlatforms = draft => [...new Set([draft.platform, ...variations(draft)])].filter(Boolean)
let drawnList, drawnCount, listed, shownPlace, wasOver = false

function renderList(data, drafts) {
  // Beside the board, the list is for putting drafts on it.
  const onBoard = side === 'board' && placed()
  const posted = data.drafts.filter(d => d.posted).sort((a, b) => b.posted - a.posted)
  const item = draft => {
    const waiting = draft.suggestions.length
    const step = sequence(drafts, draft).indexOf(draft)
    const name = nameFor(draft, step)
    const [main = el('span', {}, icon('i-doc')), ...others] = platformIcons(draft)
    const button = el('button', { onclick: () => onBoard ? placeDraft(draft.id) : select(draft.id), draggable: true, title: name },
      main, el('strong', {}, name), el('small', {}, ...draft.posted ? [el('span', {}, shortDate(dayOf(draft.posted)))] : draft.date ? [el('span', { title: `Planned for ${fullDate(draft.date)}` }, shortDate(draft.date))] : [], ...others))
    if (waiting) {
      const text = `${waiting} suggestion${waiting > 1 ? 's' : ''}`
      const badge = el('span', { className: 'badge', title: text }, waiting)
      badge.setAttribute('role', 'img')
      badge.setAttribute('aria-label', text)
      button.append(badge)
    }
    if (onBoard && onBoard.has(draft.id)) {
      const there = el('span', { className: 'there', title: 'On the board' }, icon('i-check'))
      button.append(there)
    }
    button.dataset.key = draft.id
    button.ondragstart = event => startDrag(event, draft.id)
    if (draft.id === selected && !onBoard) button.setAttribute('aria-current', 'true')
    return el('li', { className: step > 0 ? 'step' : '' }, button)
  }
  const folder = name => {
    const inside = drafts.filter(d => d.folder === name)
    const closed = data.folded.includes(name)
    const toggle = el('button', { className: 'name', onclick: () => { play(closed ? 'open' : 'close'); fold(name, !closed) } },
      icon('i-down'), el('span', {}, name), el('small', {}, inside.length))
    toggle.setAttribute('aria-expanded', !closed)
    toggle.dataset.key = 'folder ' + name
    toggle.draggable = true
    toggle.ondragstart = ({ dataTransfer }) => {
      dragged = { folder: name }
      dataTransfer.setData(FOLDER, name)
      dataTransfer.effectAllowed = 'move'
    }
    const change = el('button', { className: 'change', title: 'Rename or remove folder', onclick: () => openFolder(name) }, icon('i-edit'))
    change.setAttribute('aria-label', `Rename or remove ${name}`)
    const node = el('li', { className: 'folder' }, el('div', {}, toggle, change))
    // A closed folder still shows that the open draft is in it.
    node.classList.toggle('has-current', closed && !onBoard && inside.some(d => d.id === selected))
    node.dataset.folder = name
    if (!closed) node.append(el('ul', {}, ...inside.map(item)))
    return node
  }

  // What was posted is out of the way, the latest on top.
  const archive = () => {
    const toggle = el('button', { className: 'name', onclick: () => { play(data.archive ? 'close' : 'open'); update(data => { data.archive = !data.archive }) } },
      icon('i-down'), el('span', {}, 'Posted'), el('small', {}, posted.length))
    toggle.setAttribute('aria-expanded', !!data.archive)
    toggle.dataset.key = 'archive'
    const node = el('li', { className: 'archive' }, el('div', {}, toggle))
    node.classList.toggle('has-current', !data.archive && !onBoard && posted.some(d => d.id === selected))
    if (data.archive) node.append(el('ul', {}, ...posted.map(item)))
    return node
  }

  // Rebuilt only when something in it changed, which typing mostly does not.
  const drawn = JSON.stringify([selected, onBoard && [...onBoard], data.folded, data.archive, folders(data), [...drafts, ...posted].map(d => [d.id, d.posted, d.folder, d.date, d.series, heading(d), iconsFor(d), d.suggestions.length])])
  if (drawn === drawnList) return
  drawnList = drawn
  const focused = $('#list').contains(document.activeElement) && document.activeElement.dataset.key
  // Rows that change places slide there.
  const rows = () => [...$('#list').querySelectorAll('[data-key]')], places = rows().map(b => b.dataset.key).join()
  const were = drafts.length === drawnCount && new Map(rows().map(b => [b.dataset.key, b.offsetTop]))
  drawnCount = drafts.length
  $('#list').replaceChildren(...folders(data).map(folder), ...drafts.filter(d => !d.folder).map(item), ...posted.length ? [archive()] : [])
  $('#list > .folder + li:not(.folder, .archive)')?.classList.add('loose')
  const keys = rows()
  if (were && keys.map(b => b.dataset.key).join() !== places) for (const b of keys) {
    const by = were.get(b.dataset.key) - b.offsetTop
    if (by) slide(b, by)
  }
  if (listed) keys.filter(b => !listed.has(b.dataset.key)).forEach((b, i) => enter(b, { x: -10, y: 0, delay: Math.min(i, 8) * 25 }))
  listed = new Set(keys.map(b => b.dataset.key))
  if (focused) [...$('#list').querySelectorAll('button')].find(b => b.dataset.key === focused)?.focus()
}

const fold = (name, closed) => update(data => {
  data.folded = data.folded.filter(n => n !== name)
  if (closed) data.folded.push(name)
})

// Changes which folder some drafts are in, without counting as an edit of them.
function move(ids, name, was) {
  const back = undoNext()
  update(data => {
    // A new name keeps the folder's place.
    if (was && data.order && !data.order.includes(name)) data.order = data.order.map(n => n === was ? name : n)
    // A sequence stays together.
    const moved = data.drafts.filter(d => ids.includes(d.id)).flatMap(d => sequence(data.drafts, d))
    for (const draft of moved) draft.folder = name || undefined
  })
  return back
}

const folderChoices = draft => [
  ...['', ...folders(load())].map(name => ({ label: name || 'No folder', checked: name === (draft.folder ?? ''), run: () => { move([draft.id], name); play('drop') } })),
  null, { label: 'New folder…', checked: false, run: () => openFolder(null, draft.id) },
]

// The drafts that go out one after another, with the open one marked.
let drawnSequence
function renderSequence(data, draft) {
  const steps = sequence(data.drafts, draft), list = $('#sequence')
  list.hidden = steps.length < 2
  $('#follow').hidden = !list.hidden
  const drawn = JSON.stringify([draft.id, steps.map(d => [d.id, d.date, d.posted, heading(d)])])
  if (drawn === drawnSequence) return
  drawnSequence = drawn
  if (list.hidden) return list.replaceChildren()
  const focused = list.contains(document.activeElement) && document.activeElement.dataset.key
  const known = new Set([...list.querySelectorAll('[data-key]')].map(b => b.dataset.key))
  let last // The latest date so far.
  list.replaceChildren(...steps.map((d, i) => {
    const gap = d.date && last ? daysBetween(last, d.date) : null
    const early = gap < 0 || gap === 0 && d.date.length > 10 && last.length > 10 && d.date < last
    if (d.date && !early) last = d.date
    const when = el('small', { className: early && !d.posted ? 'early' : '' }, d.posted ? `Posted ${shortDate(dayOf(d.posted))}` : !d.date ? 'No date' : shortDate(d.date) + (early ? ', too early' : gap ? `, +${gap} day${gap > 1 ? 's' : ''}` : ''))
    const button = el('button', { draggable: true, title: nameFor(d, i), onclick: () => { if (d.id !== selected) select(d.id, view) } },
      el('b', {}, d.posted ? icon('i-check') : i + 1), el('span', {}, el('strong', {}, nameFor(d, i)), when))
    button.dataset.key = d.id
    if (d.id === draft.id) button.setAttribute('aria-current', 'step')
    button.ondragstart = event => startDrag(event, d.id)
    return el('li', {}, button)
  }), el('li', { className: 'add' }, el('button', { title: 'Add a draft at the end of the sequence', onclick: () => followUp(steps.at(-1).id) }, icon('i-plus'), 'Follow-up')))
  for (const button of list.querySelectorAll('[data-key]')) if (known.size && !known.has(button.dataset.key)) enter(button, { x: -10, y: 0 })
  if (focused) [...list.querySelectorAll('button')].find(b => b.dataset.key === focused)?.focus()
  // Only this row scrolls, not the page.
  const now = list.querySelector('[aria-current]').parentElement
  list.scrollLeft = now.offsetLeft - (list.clientWidth - now.offsetWidth) / 2
}

function followUp(id) {
  const before = load().drafts.find(d => d.id === id)
  const platform = view !== MAIN && id === selected ? view : before.platform
  play('pop')
  hop()
  const draft = createDraft({ after: id, platform })
  if (side === 'board') placeDraft(draft.id)
  select(draft.id, platform ?? MAIN)
  if (platform) $('#post [data-field=text]')?.focus()
  else focusWrite()
}
$('#follow').onclick = () => followUp(selected)

// Puts a draft in the sequence of another, or somewhere else in its own.
function putInSequence(id, other, place) {
  const back = undoNext()
  const find = (data, id) => data.drafts.find(d => d.id === id)
  update(data => join(data.drafts, find(data, id), find(data, other), place))
  play('drop')
  return back
}
function takeOut(id) {
  const back = undoNext()
  update(data => leave(data.drafts.find(d => d.id === id)))
  play('remove')
  toast('Taken out of the sequence. The draft is still here.', back)
}

function sequenceItems(draft) {
  const drafts = load().drafts, steps = sequence(drafts, draft), at = steps.indexOf(draft)
  const others = together(lastChanged(drafts)).filter(d => !steps.includes(d) && sequence(drafts, d)[0] === d)
  return [
    { label: 'Add follow-up', icon: 'i-follow', run: () => followUp(draft.id) },
    ...steps.length > 1 ? [
      ...at > 0 ? [{ label: 'Move earlier', icon: 'i-up', run: () => putInSequence(draft.id, steps[at - 1].id, at - 1) }] : [],
      ...at < steps.length - 1 ? [{ label: 'Move later', icon: 'i-down', run: () => putInSequence(draft.id, steps[at + 1].id, at + 1) }] : [],
      { label: 'Take out of the sequence', icon: 'i-close', run: () => takeOut(draft.id) },
    ] : others.length ? [{ label: 'Make it a follow-up to', icon: 'i-link', items: others.slice(0, 12).map(d => ({ label: nameFor(d, 0), run: () => putInSequence(draft.id, d.id) })) }] : [],
  ]
}

const startDrag = ({ dataTransfer }, id) => {
  dragged = { draft: id }
  dataTransfer.setData(DRAGGED, id)
  dataTransfer.effectAllowed = 'move'
}

// Names a new folder for a draft, or changes the one given.
function openFolder(name, id) {
  $('#folder-title').textContent = name ? 'Folder' : 'New folder'
  $('#folder-save').textContent = name ? 'Rename' : 'Create'
  $('#folder-remove').hidden = !name
  const input = $('#folder-name'), dialog = $('#folder-dialog')
  input.value = name ?? ''
  const inside = () => name ? load().drafts.filter(d => d.folder === name).map(d => d.id) : [id]
  dialog.returnValue = ''
  dialog.onclose = () => {
    if (dialog.returnValue === 'save' && input.value.trim()) {
      const closed = load().folded.includes(name)
      move(inside(), input.value.trim(), name)
      if (closed) fold(input.value.trim(), true)
    } else if (dialog.returnValue === 'remove') removeFolder(name)
    else render()
  }
  dialog.showModal()
  input.select()
}

const removeFolder = name =>
  toast('Folder removed. Its drafts are still here.', move(load().drafts.filter(d => d.folder === name).map(d => d.id), ''))

// One icon for each platform the user picked for the draft, or else that it is adapted for, the one it was started for first.
const iconsFor = draft => {
  const used = usedPlatforms(draft).map(groupOf), picked = draft.platforms
  return [...new Set(picked ? [...used, ...Object.keys(GROUPS)].filter(g => picked.includes(g)) : used)]
}
function platformIcons(draft) {
  const groups = iconsFor(draft), most = 4
  const icons = groups.slice(0, groups.length > most ? most - 1 : most).map(group => el('span', { title: GROUPS[group].label }, icon('b-' + group)))
  const rest = groups.slice(icons.length)
  return rest.length ? [...icons, el('span', { title: rest.map(g => GROUPS[g].label).join(', ') }, `+${rest.length}`)] : icons
}

const tabsFor = draft => [MAIN, ...Object.keys(GROUPS)].filter(g => g === MAIN || g === groupOf(view) || !draft.platforms || draft.platforms.includes(g))
function renderPlatforms(draft) {
  const own = variations(draft)
  const mark = (button, pressed, platforms) => {
    const changed = platforms.some(p => own.includes(p))
    button.setAttribute('aria-pressed', pressed)
    button.classList.toggle('own', changed)
    button.title = changed ? `${button.textContent}: has its own changes` : button.textContent
  }
  const platforms = GROUPS[groupOf(view)]?.platforms ?? []
  // The open tab always shows, even if it wasn't picked.
  const tabs = tabsFor(draft)
  for (const button of $('#platforms').querySelectorAll('[data-group]')) {
    button.hidden = !tabs.includes(button.dataset.group)
    mark(button, button.dataset.group === groupOf(view), GROUPS[button.dataset.group]?.platforms ?? [])
  }
  $('#platforms').classList.toggle('few', tabs.length < 5)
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
  const changed = isMain ? [] : differences(draft, view).map(field => field === 'title' ? PLATFORMS[view].title : field === 'to' ? 'recipients' : field === 'image' ? kindOf(content(draft, view).image) ?? 'image' : field)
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
      was.image !== is.image && (was.image ? `Has ${is.image ? 'a different' : 'its own'} ${kindOf(was.image) ?? 'image'}.` : `Has no ${kindOf(is.image) ?? 'image'}.`),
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

setPlace({
  get: () => ({ side, selected, view, skill: selectedSkill() }),
  go(place) {
    ({ side, selected, view } = place)
    pickSkill(place.skill)
    leading = false
  },
})

function accept(suggestion) {
  const back = undoNext()
  edit(draft => {
    const platform = suggestion.platform ?? MAIN
    if (suggestion.title) setField(draft, platform, 'title', suggestion.title)
    if (suggestion.text) setField(draft, platform, 'text', suggestion.text)
    draft.suggestions = draft.suggestions.filter(s => s.id !== suggestion.id)
    include(draft, platform)
    view = platform
  })
  play('save')
  hop()
  toast('Draft updated', back)
}

function restoreTo(version) {
  const back = undoNext()
  edit(draft => restoreVersion(draft, version.id))
  play('undo')
  toast('Version restored', back)
}

function removeVersion(version) {
  const back = undoNext()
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
onOpen(select)
$('#new').onclick = () => side === 'skills' ? newSkill() : newDraft()
$('#first').onclick = () => newDraft()

function newDraft(folder) {
  play('pop')
  hop()
  // An empty draft that is still around does the job.
  const empty = load().drafts.find(d => isBlank(d) && !d.posted && !d.series && !d.date && d.folder === folder && !d.versions.length && !d.suggestions.length)
  const id = empty?.id ?? createDraft().id
  if (folder && !empty) update(data => { data.drafts.find(d => d.id === id).folder = folder }, { quiet: true })
  if (side === 'board') placeDraft(id)
  select(id)
  focusWrite()
}
const isBlank = draft => !draft.name && !Object.keys(draft.variants).length && FIELDS.every(field => !draft[field])

function show(platform) {
  view = platform
  leading = false
  const draft = current(load())
  // Nothing written yet, so this also picks what the draft is for.
  if (isBlank(draft)) edit(d => { d.platform = platform === MAIN ? undefined : platform }, { quiet: true })
  else render()
}
$('#reset').onclick = () => {
  const back = undoNext()
  edit(draft => { delete draft.variants[view] })
  toast(`${label(view)} follows Draft again`, back)
}
$('#make-main').onclick = () => {
  const back = undoNext()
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
  play([...$('#platforms').querySelectorAll('[data-group]:not([hidden])')].findIndex(b => b.dataset.group === group))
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
}), (() => {
  const button = el('button', { id: 'pick-platforms', title: 'Choose platforms' }, icon('i-tune'))
  button.setAttribute('aria-label', button.title)
  button.setAttribute('aria-haspopup', 'menu')
  button.setAttribute('aria-expanded', 'false')
  return button
})())
$('#pick-platforms').onclick = event => {
  event.stopPropagation()
  const all = Object.keys(GROUPS), picked = current(load()).platforms ?? all
  openMenu(event.currentTarget, all.map(group => ({
    label: GROUPS[group].label, icon: 'b-' + group, checked: picked.includes(group), stay: true, run: on => pickPlatform(group, on),
  })), 'Platforms')
}
// Planning where a draft goes doesn't count as an edit of it. New drafts start with the same platforms.
function pickPlatform(group, on) {
  if (!on && groupOf(view) === group) view = MAIN
  update(data => {
    const draft = current(data), all = Object.keys(GROUPS)
    const picked = (draft.platforms ?? all).filter(g => g !== group)
    draft.platforms = data.platforms = all.filter(g => picked.includes(g) || on && g === group)
  })
}

const typed = ({ target }) => {
  const field = target.dataset.field
  if (!field) return
  if (field === 'handle') target.value = target.value.replace(/^@/, '')
  if (PROFILE.includes(field)) update(data => { data.profile[field] = target.value })
  else set(field, target.value)
}
// Starting a new draft on a platform fills the main version too, so that the other platforms get it.
function set(field, value) {
  const draft = current(load())
  if (view !== MAIN && (isBlank(draft) || field === 'text' && !draft.text && !Object.keys(draft.variants).length)) leading = true
  edit(draft => { setField(draft, leading ? MAIN : view, field, value); include(draft, view) }, { key: field !== 'image' && `${view} ${field}` })
}
onWrite((text, rich) => edit(draft => {
  setField(draft, MAIN, 'text', text)
  if (rich) draft.rich = rich
}, { key: 'write' }))
const clicked = ({ target }) => {
  const button = target.closest('[data-pick]')
  if (!button) return
  if (button.classList.contains('video')) togglePlay(button)
  else pick(button.dataset.pick)
}
for (const area of [$('#post'), $('#write'), $('#profile-dialog')]) {
  area.addEventListener('input', typed)
  area.addEventListener('click', clicked)
}
// Planning a draft doesn't count as an edit of it.
const pickDate = () => {
  const id = selected
  openDates($('#date'), current(load()).date, date => update(data => { data.drafts.find(d => d.id === id).date = date }, { key: 'date' }))
}
$('#date').onclick = pickDate
$('#move').onclick = ({ currentTarget }) => openMenu(currentTarget, folderChoices(current(load())), 'Folder')

$('#folder-cancel').onclick = () => $('#folder-dialog').close()

// Drafts and folders can be dragged into any order. A line shows where one would go.
// Over a folder's name a draft goes into it, and between the steps of a sequence it joins that.
const FOLDER = 'application/x-drafta-folder'
let dragged = null // { draft: id } or { folder: name }
const sidebar = $('aside')
const mark = (node, name) => {
  if (node?.classList.contains(name)) return
  for (const other of sidebar.querySelectorAll('.drop, .above, .below')) other.classList.remove('drop', 'above', 'below')
  node?.classList.add(name)
}

// Into a place in the list, which for a posted draft means out of the archive.
const revive = draft => { delete draft.posted; return draft }

// Where it would go: { node, name } to show that, and drop to do it.
function spotFor({ target, clientY }) {
  const data = load(), folder = target.closest('.folder'), name = folder?.dataset.folder
  const isLow = node => { const { top, height } = node.getBoundingClientRect(); return clientY > top + height / 2 }
  if (dragged.folder) {
    const names = folders(data).filter(n => n !== dragged.folder)
    if (name === dragged.folder || !names.length) return
    const over = folder ?? [...$('#list').querySelectorAll('.folder')].at(-1), low = !folder || isLow(folder)
    if (over.dataset.folder === dragged.folder) return
    names.splice(names.indexOf(over.dataset.folder) + low, 0, dragged.folder)
    return { node: over, name: low ? 'below' : 'above', drop: () => update(data => { data.order = names }) }
  }
  const find = (data, id) => data.drafts.find(d => d.id === id), draft = find(data, dragged.draft)
  if (!draft) return
  if (target.closest('.archive')) return draft.posted ? undefined : { node: $('#list .archive'), name: 'drop', drop: () => setPosted(draft.id, true) }
  const to = (folder, next) => () => update(data => put(data.drafts, revive(find(data, draft.id)), folder, next && find(data, next.id)))
  const row = target.closest('#list li:not(.folder)'), other = find(data, row?.querySelector('button').dataset.key)
  if (!other) return folder
    ? { node: folder, name: 'drop', drop: to(name, first(data.drafts.filter(d => d !== draft && !sequence(data.drafts, draft).includes(d)), name)) }
    : { node: $('#list'), name: 'drop', drop: to('', null) }
  if (other === draft) return
  const low = isLow(row), steps = sequence(data.drafts, other), place = steps.indexOf(other) + low
  // Posted steps don't show here.
  const here = steps.filter(d => !d.posted), between = here.indexOf(other) + low
  const inside = here.length > 1 && (steps.includes(draft) || between > 0 && between < here.length)
  const spot = { node: row, name: low ? 'below' : 'above' }
  if (!inside) return { ...spot, drop: to(other.folder, low ? after(data.drafts, other) : other) }
  const from = steps.indexOf(draft), at = from >= 0 && from < place ? place - 1 : place
  return at === from && !draft.posted ? undefined : { ...spot, drop: () => update(data => join(data.drafts, revive(find(data, draft.id)), find(data, other.id), at)) }
}
sidebar.ondragover = event => {
  if (side === 'skills' || !dragged || ![DRAGGED, FOLDER].some(type => event.dataTransfer.types.includes(type))) return
  event.preventDefault()
  const spot = spotFor(event)
  mark(spot?.node, spot?.name)
}
sidebar.ondragleave = ({ relatedTarget }) => { if (!sidebar.contains(relatedTarget)) mark() }
addEventListener('dragend', () => { mark(); dragged = null })
sidebar.ondrop = event => {
  if (!dragged) return
  event.preventDefault()
  const spot = spotFor(event)
  mark()
  dragged = null
  if (!spot) return
  play('drop')
  spot.drop()
}

// The same from the menu, or with Alt and the arrow keys.
function shift(id, by) {
  const { drafts } = load(), next = beside(drafts, drafts.find(d => d.id === id), by)
  if (next === undefined) return
  update(data => {
    const draft = data.drafts.find(d => d.id === id)
    put(data.drafts, draft, draft.folder, next && data.drafts.find(d => d.id === next.id))
  })
  play('drop')
}
function shiftFolder(name, by) {
  const names = folders(load()), at = names.indexOf(name)
  if (!names[at + by]) return
  names.splice(at, 1)
  names.splice(at + by, 0, name)
  update(data => { data.order = names })
  play('drop')
}
const orderItems = (can, go) => [
  ...can(-1) ? [{ label: 'Move up', icon: 'i-up', run: () => go(-1) }] : [],
  ...can(1) ? [{ label: 'Move down', icon: 'i-down', run: () => go(1) }] : [],
]
$('#list').onkeydown = event => {
  const by = { ArrowUp: -1, ArrowDown: 1 }[event.key], key = event.target.dataset.key
  if (!by || !event.altKey || !key) return
  event.preventDefault()
  key.startsWith('folder ') ? shiftFolder(key.slice(7), by) : shift(key, by)
}

// Dropping a draft on the sequence puts it there.
const strip = $('#sequence')
const markStep = step => {
  for (const node of strip.querySelectorAll('.before')) node.classList.remove('before')
  step?.classList.add('before')
}
const stepAt = x => [...strip.children].find(li => { const { left, width } = li.getBoundingClientRect(); return x < left + width / 2 }) ?? strip.lastElementChild
strip.ondragover = event => {
  if (!event.dataTransfer.types.includes(DRAGGED)) return
  event.preventDefault()
  markStep(stepAt(event.clientX))
}
strip.ondragleave = ({ relatedTarget }) => { if (!strip.contains(relatedTarget)) markStep() }
strip.ondragend = () => markStep()
strip.ondrop = event => {
  const id = event.dataTransfer.getData(DRAGGED)
  if (!id) return
  event.preventDefault()
  const ids = [...strip.querySelectorAll('[data-key]')].map(b => b.dataset.key), from = ids.indexOf(id)
  let to = [...strip.children].indexOf(stepAt(event.clientX))
  markStep()
  // Taking it from where it was moves the ones after it up.
  if (from >= 0 && from < to) to--
  if (from !== to) putInSequence(id, ids.find(other => other !== id), to)
}
strip.oncontextmenu = event => {
  const button = event.target.closest('[data-key]')
  if (!button) return
  event.preventDefault()
  const draft = load().drafts.find(d => d.id === button.dataset.key)
  openMenu(menuPlace(event, button), [
    postedItem(draft),
    ...sequenceItems(draft),
    null,
    { label: 'Delete', icon: 'i-trash', danger: true, run: () => removeDraft(draft.id) },
  ], nameFor(draft, 1))
}

$('#draft-name').oninput = ({ target }) => edit(draft => { draft.name = target.value }, { key: 'name' })
$('#profile').onclick = () => openProfile(false)
$('#remove-photo').onclick = () => update(data => { delete data.profile.avatar })
// Closing it any way counts as an answer, so it only opens by itself once.
$('#profile-dialog').onclose = () => update(data => { data.profile.welcomed = true })

function pick(kind) {
  const file = $('#file')
  file.value = ''
  file.accept = kind === 'avatar' ? 'image/*' : 'image/*,video/*'
  file.onchange = () => useMedia(file.files[0], kind)
  file.click()
}

async function useMedia(file, kind) {
  if (!file) return
  if (kind === 'avatar') {
    try {
      const small = await shrink(file, 128)
      update(data => { data.profile.avatar = small.toDataURL('image/jpeg', .8) })
    } catch (error) { toast(error.name === 'QuotaExceededError' ? FULL : 'That file could not be read as an image') }
    return
  }
  // A large video takes a moment, and by then another draft may be open.
  const id = selected, platform = view
  const taken = await takeMedia(file)
  if (!taken) return
  play('pop')
  update(data => {
    const draft = data.drafts.find(d => d.id === id)
    if (!draft) return
    setField(draft, isBlank(draft) ? MAIN : platform, 'image', taken.id)
    draft.updated = Date.now()
  })
}

// An image or video can also be pasted, or dropped on the post.
const mediaFrom = transfer => about(view).image && mediaIn(transfer)[0]
const pasted = event => {
  const file = mediaFrom(event.clipboardData)
  // Copied rich text can carry a picture of itself, so text wins.
  if (!file || event.clipboardData.getData('text/plain')) return
  event.preventDefault()
  useMedia(file, 'image')
}
for (const area of [$('#post'), $('#write')]) area.addEventListener('paste', pasted, true)
$('main').ondragover = event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }
$('main').ondrop = event => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  const file = side === 'drafts' && selected && mediaFrom(event.dataTransfer)
  if (file) useMedia(file, 'image')
}

const shown = () => content(current(load()), view)
$('#image').onclick = ({ currentTarget }) => {
  const id = shown().image, kind = kindOf(id)
  if (!kind) return pick('image')
  openMenu(currentTarget, [
    ...mediaActions(id, heading(current(load()))),
    { label: 'Replace', icon: 'i-image', run: () => pick('image') },
    null,
    { label: `Remove ${kind}`, icon: 'i-trash', danger: true, run: () => {
      const back = undoNext()
      set('image', '')
      play('remove')
      toast(kind === 'video' ? 'Video removed' : 'Image removed', back)
    } },
  ], kind)
}
const downloads = (draft, shown) => [
  { label: 'Everything as a zip', icon: 'i-folder', run: () => downloadAll(draft, heading(draft)) },
  { label: 'Text', icon: 'i-text', run: () => downloadText(shown, heading(draft)) },
  ...mediaActions(shown.image, heading(draft)).slice(0, 1).map(item => ({ ...item, label: kindOf(shown.image) === 'video' ? 'Video' : 'Image', icon: 'i-image' })),
]
$('#download').onclick = ({ currentTarget }) => openMenu(currentTarget, downloads(current(load()), shown()), 'Download')
// Emails and documents can take the formatting. Of the social sites, LinkedIn needs HTML to keep blank lines, and
// others can lose them because of it.
function htmlFor(text) {
  const draft = current(load())
  if (view === MAIN || about(view).to && text === draft.text && draft.rich) return htmlOf(draft)
  return about(view).post && linesOf(text)
}
$('#copy').onclick = async () => {
  const { text } = shown()
  if (await copy(text, 'Text copied', htmlFor(text))) copied($('#copy'), true)
}
// Ctrl/Cmd+C in the post itself.
$('#post').addEventListener('copy', event => {
  const { target } = event, text = target.value?.slice(target.selectionStart, target.selectionEnd)
  const html = text && target.dataset.field === 'text' && about(view).post && linesOf(text)
  if (!html) return
  event.preventDefault()
  event.clipboardData.setData('text/plain', text)
  event.clipboardData.setData('text/html', html)
})
// Servers refuse very long links. The text is on the clipboard as well, for those and for when the link stops working.
const LONGEST_LINK = 8000
$('#open').onclick = async () => {
  const { text, image } = shown(), { label, post } = about(view)
  const link = post(text), fits = link.length <= LONGEST_LINK
  await copy(text, fits ? `Opening ${label}. The text is copied too.` : `This text is too long for a link. Paste it into ${label}.`, htmlFor(text))
  const tab = open(fits ? link : post(''), '_blank')
  if (!tab) return toast(`The browser blocked ${label}. Allow pop-ups here and try again.`)
  tab.opener = null
  if (kindOf(image)) downloadMedia(image, heading(current(load())))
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
function removeDraft(id) {
  const wasOpen = id === selected && side === 'drafts', was = view
  const back = undoNext()
  const { drafts } = load(), steps = sequence(drafts, drafts.find(d => d.id === id)), at = steps.findIndex(d => d.id === id)
  const next = steps[at - 1] ?? steps[at + 1]
  update(data => { data.drafts = data.drafts.filter(d => d.id !== id) })
  // The rest of its sequence is closer than the draft changed last.
  if (next && wasOpen) select(next.id, was)
  play('remove')
  toast('Draft deleted', back)
}
$('#delete').onclick = () => removeDraft(selected)

// A posted draft leaves the list for the archive, and can come back to where it was.
function setPosted(id, on) {
  const wasOpen = id === selected && side === 'drafts', undoIt = undoNext()
  const active = ordered(load().drafts.filter(d => !d.posted)), at = active.findIndex(d => d.id === id)
  const next = active[at + 1] ?? active[at - 1]
  if (on && wasOpen) confetti($('#posted'))
  update(data => {
    const draft = data.drafts.find(d => d.id === id)
    if (on) draft.posted = Date.now()
    else delete draft.posted
  })
  play(on ? 'save' : 'drop')
  if (on && wasOpen) {
    if (next) select(next.id)
    else { selected = view = null; render() }
  }
  toast(on ? 'Posted! It’s in the archive now.' : 'Back in your drafts', undoIt)
}
$('#posted').onclick = () => setPosted(selected, !current(load()).posted)
const postedItem = draft => ({ label: draft.posted ? 'Move back to drafts' : 'Mark as posted', icon: draft.posted ? 'i-undo' : 'i-check', run: () => setPosted(draft.id, !draft.posted) })

function duplicate(id) {
  const copy = update(data => {
    const draft = structuredClone(data.drafts.find(d => d.id === id))
    Object.assign(draft, { id: newId(), updated: Date.now(), name: `${heading(draft) || 'Empty draft'} copy`, suggestions: [], posted: undefined })
    leave(draft)
    data.drafts.push(draft)
    return draft
  })
  play('pop')
  if (side === 'drafts') select(copy.id)
}

function rename(id) {
  select(id, id === selected ? view : null)
  $('#draft-name').select()
}

$('#list').oncontextmenu = event => {
  const button = event.target.closest('button'), folder = event.target.closest('.folder')
  const data = load()
  const draft = data.drafts.find(d => d.id === button?.dataset.key)
  const name = !draft && folder?.dataset.folder
  if (!draft && !name) return
  event.preventDefault()
  const at = menuPlace(event, button ?? folder)
  if (name) {
    const closed = data.folded.includes(name)
    return openMenu(at, [
      { label: closed ? 'Open' : 'Close', icon: 'i-down', run: () => fold(name, !closed) },
      { label: 'New draft here', icon: 'i-plus', run: () => { newDraft(name) } },
      { label: 'Rename', icon: 'i-edit', run: () => openFolder(name) },
      ...orderItems(by => !!folders(load())[folders(load()).indexOf(name) + by], by => shiftFolder(name, by)),
      null,
      { label: 'Remove folder, keep drafts', icon: 'i-close', run: () => removeFolder(name) },
    ], name)
  }
  openMenu(at, [
    postedItem(draft),
    ...side === 'board' ? [{ label: 'Open', icon: 'i-doc', run: () => select(draft.id) }]
      : [{ label: 'Put on the board', icon: 'i-board', run: () => { side = 'board'; render(); placeDraft(draft.id) } }],
    { label: 'Rename', icon: 'i-edit', run: () => rename(draft.id) },
    { label: draft.date ? 'Change post date' : 'Set post date', icon: 'i-calendar', run: () => { select(draft.id, draft.id === selected ? view : null); pickDate() } },
    ...sequenceItems(draft),
    null,
    ...orderItems(by => beside(load().drafts, draft, by) !== undefined, by => shift(draft.id, by)),
    { label: 'Move to folder', icon: 'i-folder', items: folderChoices(draft) },
    { label: 'Duplicate', icon: 'i-copy', run: () => duplicate(draft.id) },
    { label: 'Download', icon: 'i-download', items: downloads(draft, content(draft)) },
    { label: 'Copy text', icon: 'i-text', run: async () => { if (await copy(draft.text, 'Text copied', htmlOf(draft))) play('copy') } },
    null,
    { label: 'Delete', icon: 'i-trash', danger: true, run: () => removeDraft(draft.id) },
  ], heading(draft))
}

// One undo for the whole site. Fields that aren't saved as you type, such as a folder's name, keep the browser's own.
const ownUndo = target => target.closest?.('dialog, #link-form')
function step(event, again) {
  event.preventDefault()
  event.stopPropagation()
  if ($('dialog[open]')) return
  play((again ? redo : undo)() ? again ? 'pop' : 'undo' : 'tap')
}
addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || ownUndo(event.target)) return
  const key = event.key.toLowerCase()
  if (key === 'z') step(event, event.shiftKey)
  else if (key === 'y' && !event.shiftKey) step(event, true)
}, true)
addEventListener('beforeinput', event => {
  if (/^history/.test(event.inputType) && !ownUndo(event.target)) step(event, event.inputType === 'historyRedo')
}, true)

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

for (const type of ['drafta-change', 'storage']) addEventListener(type, () => { render(); stopHidden() })
addEventListener('hashchange', followLink)
addEventListener('error', ({ error }) => { if (error?.name === 'QuotaExceededError') toast(FULL) })

// Handles were once saved with their @.
if (load().profile.handle?.startsWith('@')) update(data => { data.profile.handle = data.profile.handle.slice(1) })

render()
ready.then(render) // The text needn't wait for images.
followLink()
registerTools()

const { profile } = load()
if (!profile.welcomed && !profile.name) openProfile(true)
