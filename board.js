// The moodboard: an endless page with drafts as cards, drawings, notes, stickers and pictures.
// Saved apart from the drafts, so that writing stays fast, as { items: [item] }, the last one on top.
// item: {
//   id, kind, x, y,      its top left corner. With on, that is within the item it is stuck to, and it moves along
//   on?,
//   draft: draft, as      a draft's id and the platform it is shown as
//   note: text, color, w
//   sticker: name, w, turn
//   image: image, w, ratio?      an image or video, see files.js
//   ink: color, w, high?, points      a line, as [x, y, x, y, …] from x and y. high is a highlighter
// }
import { load, content, about, variations, groupOf, MAIN, PLATFORMS, newId } from './store.js'
import { $, el, icon } from './dom.js'
import { drawPost } from './preview.js'
import { drawMedia, kindOf, togglePlay, isPlaying, takeMedia, mediaIn, mediaActions } from './media.js'
import { record, undo, redo, canUndo, canRedo } from './history.js'
import { openMenu, menuPlace } from './menu.js'
import { play, pop, enter } from './juice.js'
import { sequence } from './sequence.js'
import { line, tie, brush } from './strings.js'

export const DRAGGED = 'application/x-drafta'
const KEY = 'drafta-board'
const board = $('#board'), surface = $('#surface'), bar = $('#item-bar')
const SVG = 'http://www.w3.org/2000/svg'
const PENS = { ink: 'var(--ink)', red: '#f0506e', yellow: '#f5b81f', green: '#2fae76', blue: '#6467f0' }
const PAPERS = { yellow: '#ffe27a', pink: '#ffc0d3', green: '#b5ecd0', blue: '#c3d4ff', lilac: '#dcc9ff' }
const HIGH = { yellow: '#ffd21f', pink: '#ff7ba5', green: '#4fdc9a', blue: '#6aa5ff', lilac: '#b48cff' }

let items = [], stored
let open = () => {}
export const onOpen = listener => { open = listener }

function read() {
  const now = localStorage.getItem(KEY)
  if (now === stored) return
  stored = now
  items = JSON.parse(now)?.items ?? []
}
const find = id => items.find(item => item.id === id)

// Saves what was done to the items. All of it can be undone.
function commit(key) {
  const before = stored, after = JSON.stringify({ items })
  if (after === before) return
  try { localStorage.setItem(KEY, after) }
  catch (error) {
    stored = undefined // Shows what is really saved.
    renderBoard()
    throw error
  }
  stored = after
  const put = text => () => {
    if (text) localStorage.setItem(KEY, text)
    else localStorage.removeItem(KEY)
    dispatchEvent(new Event('drafta-change'))
  }
  record({ undo: put(before ?? null), redo: put(after), key: key && `board ${key}` })
  dispatchEvent(new Event('drafta-change'))
}

// The drafts on the board.
export function placed() {
  read()
  return new Set(items.filter(item => item.kind === 'draft').map(item => item.draft))
}

// ---- Drawing the items

const nodes = new Map() // By item id.
let chosen = null, editing = null
let view = null // { x, y, z }: where the board's corner is on the screen, and how large it is.

export function renderBoard() {
  read()
  const { drafts, profile } = load()
  const known = new Map(drafts.map(d => [d.id, d]))
  // Something stays saved while its draft is deleted, in case that is undone.
  const there = new Map(items.filter(item => item.kind !== 'draft' || known.has(item.draft)).map(item => [item.id, item]))
  for (const item of there.values()) if (item.on && !there.has(item.on)) there.delete(item.id)
  for (const [id, node] of nodes) if (!there.has(id)) { node.remove(); nodes.delete(id) }
  if (!there.has(chosen)) chosen = null
  if (!there.has(editing)) editing = null

  for (const [id, item] of there) if (!nodes.has(id)) nodes.set(id, make(item))
  for (const [id, item] of there) {
    const node = nodes.get(id), parent = item.on ? nodes.get(item.on) : surface
    if (node.parentNode !== parent) parent.append(node)
    node.style.zIndex = items.indexOf(item) + 1
    // A preview has to be on the page before it can be drawn.
    const shown = item.kind === 'draft' && content(known.get(item.draft), item.as)
    const steps = shown ? sequence(drafts, known.get(item.draft)) : []
    node.step = steps.length > 1 ? steps.indexOf(known.get(item.draft)) + 1 : 0
    const look = JSON.stringify([item, shown, node.step, kindOf(item.image ?? shown.image), shown && [known.get(item.draft).name, profile]])
    if (node.look !== look) { paint(node, item, shown, known.get(item.draft), profile); node.look = look }
  }
  tieCards()
  $('#board-empty').hidden = there.size > 0
  $('#board-undo').disabled = !canUndo()
  $('#board-redo').disabled = !canRedo()
  if (!view) fit()
  else look()
  renderBar()
}

// Joins the cards of each sequence, in order. Steps that aren't here are skipped.
function tieCards() {
  if (board.hidden) return
  const { drafts } = load(), cards = new Map(), pairs = []
  for (const item of items) if (item.kind === 'draft' && nodes.has(item.id) && !cards.has(item.draft)) cards.set(item.draft, item)
  const done = new Set()
  for (const { series } of drafts) {
    if (!series || done.has(series)) continue
    done.add(series)
    const here = sequence(drafts, drafts.find(d => d.series === series)).map(d => cards.get(d.id)).filter(Boolean)
    for (let i = 1; i < here.length; i++) pairs.push({ id: `${here[i - 1].id} ${here[i].id}`, a: boxOf(here[i - 1]), b: boxOf(here[i]) })
  }
  tie(pairs)
}
// Cards grow when their images arrive.
const sizes = new ResizeObserver(() => tieCards())

function make(item) {
  const node = el('div', { className: 'item ' + item.kind })
  node.dataset.id = item.id
  if (item.kind !== 'ink') {
    node.tabIndex = 0
    node.setAttribute('role', 'group')
  }
  if (item.kind === 'draft') {
    node.append(el('div', { className: 'label' }), el('div', { className: 'face', inert: true }))
    sizes.observe(node)
  }
  if (item.kind === 'note') {
    const text = el('textarea', { tabIndex: -1, rows: 1, placeholder: 'Write a note', maxLength: 2000 })
    text.setAttribute('aria-label', 'Note')
    text.oninput = () => { find(item.id).text = text.value; commit('note ' + item.id) }
    text.onblur = () => stopEditing(item.id)
    node.append(el('div', { className: 'paper' }, el('div', { className: 'mirror' }), text))
  }
  if (item.kind === 'image') node.append(el('div', { className: 'media' }))
  if (item.kind === 'sticker' || item.kind === 'ink') {
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('aria-hidden', 'true')
    if (item.kind === 'ink') svg.innerHTML = '<path class="hit"/><path/>'
    node.append(svg)
  }
  if (['note', 'image', 'sticker'].includes(item.kind)) node.append(el('i', { className: 'handle' }))
  return node
}

function paint(node, item, shown, draft, profile) {
  put(node, item)
  if (item.kind === 'draft') {
    const [label, face] = node.children
    const title = draft.name?.trim() || ''
    label.replaceChildren(...node.step ? [el('b', {}, node.step)] : [], title)
    node.setAttribute('aria-label', `${node.step ? `Step ${node.step}` : 'Draft'}: ${title || shown.text.slice(0, 60) || 'empty'}`)
    if (item.as === MAIN) {
      face.className = 'face plain'
      delete face.dataset.platform
      face.replaceChildren(...shown.title ? [el('strong', {}, shown.title)] : [], el('p', {}, shown.text || (shown.title ? '' : 'Empty draft')),
        el('div', { className: 'media' }))
      drawMedia(face.lastChild, shown.image, '')
    } else {
      face.classList.remove('plain')
      face.classList.add('post')
      drawPost(face, shown, profile, 'No image yet')
    }
  }
  if (item.kind === 'note') {
    node.style.setProperty('--paper', PAPERS[item.color])
    node.style.width = item.w + 'px'
    node.setAttribute('aria-label', `Note: ${item.text}`)
    const [mirror, text] = node.firstChild.children
    mirror.textContent = item.text + '\u200b'
    if (text.value !== item.text) text.value = item.text
  }
  if (item.kind === 'sticker') {
    node.setAttribute('aria-label', 'Sticker')
    node.firstChild.innerHTML = `<use href="#s-${item.name}"/>`
  }
  if (item.kind === 'image') {
    node.setAttribute('aria-label', kindOf(item.image) === 'video' ? 'Video' : 'Image')
    node.style.width = item.w + 'px'
    if (item.ratio) node.firstChild.style.aspectRatio = item.ratio
    drawMedia(node.firstChild, item.image, '')
  }
  if (item.kind === 'ink') {
    const path = line(item.points)
    node.classList.toggle('high', !!item.high)
    for (const part of node.firstChild.children) {
      part.setAttribute('d', path)
      part.style.strokeWidth = item.w + 'px'
    }
    node.firstChild.lastChild.style.stroke = (item.high ? HIGH : PENS)[item.color]
  }
}

// Only what changes while something is dragged.
function put(node, item) {
  node.style.left = item.x + 'px'
  node.style.top = item.y + 'px'
  if (item.kind === 'sticker') {
    node.style.width = node.style.height = item.w + 'px'
    node.style.rotate = item.turn + 'deg'
  } else if (item.w && item.kind !== 'ink') node.style.width = item.w + 'px'
}

// ---- The view

function look() {
  surface.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`
  board.style.setProperty('--z', view.z)
  // The dots get further apart when there would be too many.
  const gap = 24 * view.z * 2 ** Math.max(0, Math.ceil(Math.log2(.7 / view.z)))
  board.style.backgroundSize = `${gap}px ${gap}px`
  board.style.backgroundPosition = `${view.x}px ${view.y}px`
  $('#zoom-fit').textContent = Math.round(view.z * 100) + '%'
  placeBar()
}
const toBoard = (x, y) => {
  const { left, top } = board.getBoundingClientRect()
  return { x: (x - left - view.x) / view.z, y: (y - top - view.y) / view.z }
}
const middle = () => {
  const { left, top, width, height } = board.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}
function zoom(to, at = middle()) {
  const z = Math.max(.1, Math.min(4, to)), { left, top } = board.getBoundingClientRect()
  const x = at.x - left, y = at.y - top
  view = { x: x - (x - view.x) * z / view.z, y: y - (y - view.y) * z / view.z, z }
  look()
}

// Where an item is on the board, whatever it is stuck to.
function boxOf(item) {
  const on = item.on ? find(item.on) : { x: 0, y: 0 }
  if (item.kind !== 'ink') {
    const { offsetWidth: w, offsetHeight: h } = nodes.get(item.id)
    return { x: on.x + item.x, y: on.y + item.y, w, h }
  }
  const xs = item.points.filter((_, i) => i % 2 === 0), ys = item.points.filter((_, i) => i % 2)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x: on.x + item.x + x, y: on.y + item.y + y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
const visible = () => items.filter(item => nodes.has(item.id))

function fit(shown = visible(), most = 1) {
  const { width, height } = board.getBoundingClientRect()
  view ??= { x: width / 2, y: height / 2, z: 1 }
  const boxes = shown.map(boxOf)
  if (boxes.length) {
    const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
    const w = Math.max(...boxes.map(b => b.x + b.w)) - x, h = Math.max(...boxes.map(b => b.y + b.h)) - y
    const side = Math.min(56, width * .06), top = 64, bottom = 92
    const z = Math.max(.1, Math.min(most, (width - side * 2) / w, (height - top - bottom) / h))
    view = { z, x: (width - w * z) / 2 - x * z, y: top + (height - top - bottom - h * z) / 2 - y * z }
  }
  look()
}
$('#zoom-in').onclick = () => zoom(view.z * 1.25)
$('#zoom-out').onclick = () => zoom(view.z / 1.25)
$('#zoom-fit').onclick = () => fit()
$('#board-undo').onclick = () => { undo(); play('undo') }
$('#board-redo').onclick = () => { redo(); play('pop') }

let ctrl = false // Whether the key is really down.
for (const type of ['keydown', 'keyup']) addEventListener(type, event => { ctrl = event.ctrlKey }, true)
addEventListener('blur', () => { ctrl = false })
board.addEventListener('wheel', event => {
  event.preventDefault()
  const by = event.deltaMode ? 16 : 1
  if (event.ctrlKey || event.metaKey) {
    // A pinch on a trackpad says that Ctrl is held, and moves in much smaller steps than scrolling does.
    const step = event.deltaY * by, pinch = event.ctrlKey && !ctrl
    return zoom(view.z * Math.exp(-(pinch ? Math.max(-40, Math.min(40, step)) * .01 : Math.max(-100, Math.min(100, step)) * .002)), { x: event.clientX, y: event.clientY })
  }
  view.x -= event.deltaX * by
  view.y -= event.deltaY * by
  look()
}, { passive: false })

// ---- Adding things

function isFree(x, y, w, h, skip = []) {
  const gap = 44
  return !visible().filter(item => !skip.includes(item.id) && !item.on && item.kind !== 'ink').map(boxOf)
    .some(b => x < b.x + b.w + gap && b.x < x + w + gap && y < b.y + b.h + gap && b.y < y + h + gap)
}

// The nearest free spot to the middle of what is on screen.
function freeSpot(w, h, skip) {
  const at = middle(), { x: mx, y: my } = toBoard(at.x, at.y)
  const free = (x, y) => isFree(x, y, w, h, skip)
  for (let far = 0; far < 6000; far += 40) {
    const spots = far ? Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]) : [[0, 0]]
    for (const [dx, dy] of spots) {
      const x = mx - w / 2 + dx * far, y = my - h / 2 + dy * far
      if (free(x, y)) return { x: Math.round(x), y: Math.round(y) }
    }
  }
  return { x: mx, y: my }
}

const inView = item => {
  const b = boxOf(item), { width, height } = board.getBoundingClientRect()
  const left = b.x * view.z + view.x, top = b.y * view.z + view.y
  return left >= 0 && top >= 0 && left + b.w * view.z <= width && top + b.h * view.z <= height
}
const showAll = some => { if (!some.every(inView)) fit(some, view.z) }

// Moves the view when an item isn't in it.
function showItem(item) {
  const b = boxOf(item), { width, height } = board.getBoundingClientRect()
  const left = b.x * view.z + view.x, top = b.y * view.z + view.y
  if (left >= 0 && top >= 0 && left + Math.min(b.w * view.z, width) <= width + 1 && top + Math.min(b.h * view.z, height) <= height + 1) return
  view.x = width / 2 - (b.x + b.w / 2) * view.z
  view.y = Math.max(height / 2 - (b.y + b.h / 2) * view.z, 60 - b.y * view.z)
  look()
}

// Puts a new item on the page, because its size is only known once it is drawn.
function draw(item) {
  item = { id: newId(), x: 0, y: 0, ...item }
  items.push(item)
  const node = make(item)
  nodes.set(item.id, node)
  surface.append(node)
  if (item.kind === 'draft') {
    const { drafts, profile } = load(), draft = drafts.find(d => d.id === item.draft)
    paint(node, item, content(draft, item.as), draft, profile)
  } else paint(node, item)
  return item
}

function add(item, at) {
  item = draw(item)
  const { w, h } = boxOf(item)
  Object.assign(item, at ? { x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2) } : freeSpot(w, h, [item.id]))
  if (at && item.kind === 'sticker') stick(item)
  chosen = item.id
  commit()
  showItem(item)
  pop(nodes.get(item.id))
  return item
}

const card = draft => ({ kind: 'draft', draft: draft.id, as: draft.platform ?? variations(draft)[0] ?? MAIN })
const cardOf = draft => items.find(item => item.kind === 'draft' && item.draft === draft.id)

// Puts drafts in rows of four, every other row the other way so that the strings between them stay short.
function addCards(drafts, at) {
  const added = drafts.map(draft => draw(card(draft))), gap = 90, rows = []
  for (let i = 0; i < added.length; i += 4) rows.push(added.slice(i, i + 4))
  const sizes = new Map(added.map(item => [item, boxOf(item)]))
  const wide = Math.max(...rows.map(row => row.reduce((sum, item) => sum + sizes.get(item).w + gap, -gap)))
  const highs = rows.map(row => Math.max(...row.map(item => sizes.get(item).h)))
  const high = highs.reduce((sum, h) => sum + h + gap, -gap)
  // Dropped on a place, the first card is what goes there.
  const corner = at ? { x: at.x - sizes.get(added[0]).w / 2, y: at.y - sizes.get(added[0]).h / 2 } : freeSpot(wide, high, added.map(item => item.id))
  let y = corner.y
  rows.forEach((row, i) => {
    let x = i % 2 ? corner.x + wide : corner.x
    for (const item of row) {
      const { w } = sizes.get(item)
      if (i % 2) x -= w
      Object.assign(item, { x: Math.round(x), y: Math.round(y) })
      x += i % 2 ? -gap : w + gap
    }
    y += highs[i] + gap
  })
  chosen = added[0].id
  commit()
  showAll(added)
  added.forEach((item, i) => enter(nodes.get(item.id), { y: -14, delay: i * 50 }))
}

// A draft in a sequence brings the rest of it, unless some of that is already here.
export function placeDraft(id, at) {
  read()
  if (!view) renderBoard()
  const { drafts } = load(), draft = drafts.find(d => d.id === id)
  if (!draft) return
  const there = cardOf(draft)
  if (there && !at) {
    choose(there.id)
    showItem(there)
    pop(nodes.get(there.id))
    return play('pop')
  }
  play('drop')
  const steps = sequence(drafts, draft)
  if (steps.length > 1 && !steps.some(cardOf)) return addCards(steps, at)
  add(card(draft), at ?? beside(steps, draft))
}

// The middle of the spot next to the step before it, if that is here and there is room.
function beside(steps, draft) {
  const before = steps.slice(0, steps.indexOf(draft)).findLast(cardOf)
  if (!before) return
  const item = cardOf(before), b = boxOf(item)
  const node = draw(card(draft)), size = boxOf(node)
  items.pop()
  nodes.get(node.id).remove()
  nodes.delete(node.id)
  const x = b.x + b.w + 90
  if (isFree(x, b.y, size.w, size.h)) return { x: x + size.w / 2, y: b.y + size.h / 2 }
}
const missing = draft => {
  const steps = sequence(load().drafts, draft)
  return steps.length > 1 ? steps.filter(d => !cardOf(d)) : []
}

function addRest(id) {
  const back = missing(load().drafts.find(d => d.id === id))
  for (const draft of back) placeDraft(draft.id)
}

async function addMedia(file, at) {
  const taken = await takeMedia(file)
  if (!taken) return
  play('pop')
  const w = Math.round(Math.min(320, taken.width)), h = w * taken.height / taken.width
  const free = at ?? freeSpot(w, h)
  add({ kind: 'image', image: taken.id, w, ratio: +(taken.width / taken.height).toFixed(4) }, at ?? { x: free.x + w / 2, y: free.y + h / 2 })
}

// Sticks an item to the draft or picture that its middle is on, or takes it off. Items stick once: x and y must be on the board.
function stick(item) {
  const b = boxOf(item), x = b.x + b.w / 2, y = b.y + b.h / 2
  const under = visible().filter(other => other !== item && ['draft', 'image'].includes(other.kind)).findLast(other => {
    const o = boxOf(other)
    // Something much larger, such as a ring around several drafts, belongs to none of them.
    return x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h && b.w < o.w * 1.4 && b.h < o.h * 1.4
  })
  if (!under) return
  item.on = under.id
  item.x -= under.x
  item.y -= under.y
}
function loosen(item) {
  if (!item.on) return
  const on = find(item.on)
  item.x += on.x
  item.y += on.y
  delete item.on
}
function raise(item) {
  items = [...items.filter(other => other !== item), item]
}

function remove(id) {
  items = items.filter(item => item.id !== id && item.on !== id)
  play('remove')
  commit()
}

// ---- The chosen item

function choose(id) {
  if (chosen === id) return
  chosen = id
  renderBar()
}

const paints = (colors, current, pick) => Object.entries(colors).map(([name, color]) => {
  const button = el('button', { className: 'paint', title: name[0].toUpperCase() + name.slice(1), onclick: () => pick(name) })
  button.setAttribute('aria-label', button.title)
  button.setAttribute('aria-pressed', name === current)
  button.style.setProperty('--paint', color)
  return button
})
const action = (label, name, onclick, text) => {
  const button = el('button', { title: label, onclick }, icon(name), text ? el('span', {}, label) : '')
  if (!text) button.setAttribute('aria-label', label)
  return button
}
const badge = platform => platform === MAIN ? 'i-text' : 'b-' + groupOf(platform)
const looks = item => [MAIN, ...Object.keys(PLATFORMS)].map(platform => ({
  label: platform === MAIN ? 'Plain text' : about(platform).label, checked: item.as === platform, icon: badge(platform),
  run: () => { find(item.id).as = platform; commit(); pop(nodes.get(item.id)) },
}))

let drawnBar
function renderBar() {
  for (const [id, node] of nodes) {
    node.classList.toggle('chosen', id === chosen)
    node.classList.toggle('editing', id === editing)
  }
  const item = !dragging && tool === 'move' && !editing && find(chosen)
  bar.hidden = !item
  if (!item) return
  const video = nodes.get(item.id)?.querySelector('.media.video'), on = !!video && isPlaying(video)
  const drawn = JSON.stringify([item.id, item.as, item.color, !!video, on])
  if (drawn !== drawnBar || !bar.children.length) {
    drawnBar = drawn
    const change = (field, value) => { find(item.id)[field] = value; commit() }
    bar.replaceChildren(
      ...item.kind === 'draft' ? [
        action('Open', 'i-doc', () => open(item.draft, item.as), true),
        (() => {
          const button = action(`Shown as ${item.as === MAIN ? 'plain text' : about(item.as).label}`, badge(item.as), () => openMenu(button, looks(item), 'Show as'))
          button.append(icon('i-down'))
          button.id = 'show-as'
          button.setAttribute('aria-haspopup', 'menu')
          return button
        })(),
      ] : [],
      ...video ? [action(on ? 'Pause' : 'Play', on ? 'i-pause' : 'i-play', () => togglePlay(nodes.get(item.id).querySelector('.media.video')), item.kind === 'image')] : [],
      ...item.kind === 'image' ? mediaActions(item.image).map(({ label, icon, run }) => action(label, icon, run)) : [],
      ...item.kind === 'note' ? [action('Edit', 'i-edit', () => edit(item.id)), ...paints(PAPERS, item.color, name => change('color', name))] : [],
      ...item.kind === 'ink' ? paints(item.high ? HIGH : PENS, item.color, name => change('color', name)) : [],
      action('Remove from the board', 'i-trash', () => remove(item.id)))
  }
  placeBar()
}
function placeBar() {
  if (bar.hidden) return
  const item = find(chosen)
  if (!item || !nodes.has(chosen)) return
  const b = boxOf(item), { width, height } = board.getBoundingClientRect(), gap = item.kind === 'draft' ? 12 : 16
  // Beside the name when there is room, or else above that too.
  const label = item.kind === 'draft' && nodes.get(chosen).firstChild, wide = b.w * view.z
  const beside = label && label.offsetWidth && (label.offsetWidth * view.z + bar.offsetWidth + 16 < wide)
  const name = label && !beside ? label.offsetHeight * view.z : 0
  const above = b.y * view.z + view.y - bar.offsetHeight - gap - name, under = (b.y + b.h) * view.z + view.y + gap
  const y = above > 8 ? above : under < height - 130 ? under : 64
  const x = b.x * view.z + view.x + (beside && y === above ? wide - bar.offsetWidth : (wide - bar.offsetWidth) / 2)
  bar.style.left = Math.max(8, Math.min(x, width - bar.offsetWidth - 8)) + 'px'
  bar.style.top = Math.max(8, Math.min(y, height - 130)) + 'px'
}

function edit(id) {
  chosen = editing = id
  renderBar()
  const text = nodes.get(id).querySelector('textarea')
  text.focus()
  text.setSelectionRange(text.value.length, text.value.length)
}
function stopEditing(id) {
  if (editing !== id) return
  editing = null
  if (find(id) && !find(id).text.trim()) {
    items = items.filter(item => item.id !== id)
    commit('note ' + id)
  } else renderBar()
}

addEventListener('drafta-play', renderBar)
surface.addEventListener('focusin', ({ target }) => { if (target.matches('.item')) choose(target.dataset.id) })
board.addEventListener('contextmenu', event => {
  const item = find(event.target.closest('.item')?.dataset.id)
  if (event.target.closest('textarea:focus')) return
  event.preventDefault()
  if (!item) return
  choose(item.id)
  openMenu(menuPlace(event, nodes.get(item.id)), [
    ...item.kind === 'draft' ? [
      { label: 'Open', icon: 'i-doc', run: () => open(item.draft, item.as) },
      { label: 'Show as', icon: 'i-image', items: looks(item) },
      ...missing(load().drafts.find(d => d.id === item.draft)).length ? [{ label: 'Add the rest of the sequence', icon: 'i-follow', run: () => addRest(item.draft) }] : [],
    ] : [],
    ...mediaActions(item.image ?? (item.kind === 'draft' ? content(load().drafts.find(d => d.id === item.draft), item.as).image : null)),
    ...item.kind === 'note' ? [{ label: 'Edit', icon: 'i-edit', run: () => edit(item.id) }] : [],
    { label: 'Bring to front', icon: 'i-upload', run: () => { raise(find(item.id)); commit() } },
    { label: 'Send to back', icon: 'i-download', run: () => { items = [find(item.id), ...items.filter(i => i.id !== item.id)]; commit() } },
    null,
    { label: 'Remove from the board', icon: 'i-trash', danger: true, run: () => remove(item.id) },
  ], 'Item')
})

// ---- Tools

let tool = 'move', sticker = 'heart'
const colors = { pen: 'ink', high: 'yellow', note: 'yellow' }
function use(name) {
  tool = name
  board.dataset.tool = name
  for (const button of $('#tools-board').querySelectorAll('button')) button.setAttribute('aria-pressed', button.dataset.tool === name)
  $('#stickers').hidden = name !== 'sticker'
  const choices = { pen: PENS, high: HIGH, note: PAPERS }[name]
  $('#paints').hidden = !choices
  if (choices) $('#paints').replaceChildren(...paints(choices, colors[name], color => { colors[name] = color; use(name) }))
  if (name !== 'move') chosen = null
  renderBar()
}
$('#tools-board').onclick = ({ target, detail }) => {
  const name = target.closest('button')?.dataset.tool
  if (!name) return
  if (name === 'image') return $('#board-file').click()
  // From the keyboard there is nowhere to click, so a note goes in the middle.
  if (name === 'note' && !detail) return addNote()
  use(name === tool ? 'move' : name)
}
$('#board-file').onchange = ({ target }) => {
  for (const file of target.files) addMedia(file)
  target.value = ''
}
$('#stickers').onclick = ({ target, detail }) => {
  const button = target.closest('button')
  if (!button) return
  sticker = button.dataset.sticker
  pop(button.firstChild)
  for (const other of $('#stickers').children) other.setAttribute('aria-pressed', other === button)
  if (!detail) addSticker()
}
function addNote(at) {
  play('pop')
  const item = add({ kind: 'note', text: '', color: colors.note, w: 200 }, at)
  use('move')
  edit(item.id)
}
function addSticker(at) {
  play('pop')
  const wide = ['yes', 'maybe', 'no', 'fix', 'post'].includes(sticker)
  add({ kind: 'sticker', name: sticker, w: Math.round((wide ? 130 : 84) / Math.max(.4, Math.min(1.5, view.z))), turn: sticker === 'arrow' ? 0 : Math.round(Math.random() * 20 - 10) }, at)
  use('move')
  chosen = items.at(-1).id
  renderBar()
}

// ---- Pointers

const pointers = new Map()
let dragging = null // What the pointer is doing: { move(event), end(event), cancel() }.
let tap = {} // The last item that was tapped, for a double tap.

board.addEventListener('pointerdown', event => {
  if (event.button === 2 || event.target.closest('.float, .editing')) return
  // A second finger moves and zooms instead.
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  board.setPointerCapture(event.pointerId)
  if (pointers.size === 2) {
    dragging?.cancel?.()
    dragging = pinch()
    return
  }
  if (pointers.size > 2) return
  if (editing) nodes.get(editing).querySelector('textarea').blur()
  const id = event.target.closest('.item')?.dataset.id
  const start = event.button === 1 ? pan
    : { pen: ink, high: ink, erase, note: stamp, sticker: stamp }[tool] ?? (event.target.closest('.handle') ? resize : id ? drag : pan)
  dragging = start(event, id)
  renderBar()
})
let brushed = null
board.addEventListener('pointermove', event => {
  // Passing over a string, with nothing held, makes it swing.
  if (!pointers.size && view) {
    const at = toBoard(event.clientX, event.clientY)
    if (brushed) brush(at.x, at.y, at.x - brushed.x, at.y - brushed.y, 26 / Math.min(1, view.z))
    brushed = at
  } else brushed = null
  if (!pointers.has(event.pointerId)) return
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  dragging?.move(event)
})
for (const type of ['pointerup', 'pointercancel']) board.addEventListener(type, event => {
  if (!pointers.delete(event.pointerId)) return
  const done = dragging
  if (pointers.size) { if (pointers.size === 1) dragging = null; return }
  dragging = null
  if (type === 'pointerup') done?.end?.(event)
  else done?.cancel?.()
  renderBar()
})

function pan({ clientX, clientY }) {
  const from = { ...view }
  let moved = false
  board.classList.add('panning')
  const cancel = () => board.classList.remove('panning')
  return {
    move(event) {
      moved ||= Math.hypot(event.clientX - clientX, event.clientY - clientY) > 4
      view.x = from.x + event.clientX - clientX
      view.y = from.y + event.clientY - clientY
      look()
    },
    end() { cancel(); if (!moved) { chosen = null; document.activeElement.blur?.() } },
    cancel,
  }
}

function pinch() {
  const now = () => {
    const [a, b] = [...pointers.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }
  }
  let last = now()
  return {
    move() {
      if (pointers.size < 2) return
      const next = now()
      view.x += next.x - last.x
      view.y += next.y - last.y
      zoom(view.z * next.far / last.far, next)
      last = next
    },
  }
}

function drag(event, id) {
  const item = find(id), node = nodes.get(id), before = structuredClone(items)
  const again = tap.id === id && Date.now() - tap.time < 400, was = chosen
  let from = null
  chosen = id
  return {
    move({ clientX, clientY }) {
      if (!from) {
        if (Math.hypot(clientX - event.clientX, clientY - event.clientY) < 4) return
        // On the board itself while it moves, and in front of the rest.
        loosen(item)
        raise(item)
        surface.append(node)
        node.style.zIndex = items.length + 1
        node.classList.add('dragging')
        from = { x: item.x, y: item.y }
        play('tap')
      }
      item.x = Math.round(from.x + (clientX - event.clientX) / view.z)
      item.y = Math.round(from.y + (clientY - event.clientY) / view.z)
      put(node, item)
      if (item.kind === 'draft') tieCards()
    },
    end() {
      node.classList.remove('dragging')
      if (from) {
        if (item.kind === 'sticker' || item.kind === 'ink') stick(item)
        play('drop')
        commit()
        node.focus({ preventScroll: true })
        return
      }
      tap = { id, time: Date.now() }
      if (item.kind === 'note' && (again || was === id)) edit(id)
      else if (again && item.kind === 'draft') open(item.draft, item.as)
      else if (again && kindOf(item.image) === 'video') togglePlay(node.firstChild)
    },
    cancel() {
      node.classList.remove('dragging')
      items = before
      renderBoard()
    },
  }
}

// Notes and pictures get wider. Stickers grow and turn around their middle.
function resize(event, id) {
  const item = find(id), node = nodes.get(id), from = { ...item }
  const box = boxOf(item), at = toBoard(event.clientX, event.clientY)
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const grip = p => ({ far: Math.hypot(p.x - cx, p.y - cy), angle: Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI })
  const first = grip(at)
  chosen = id
  return {
    move({ clientX, clientY }) {
      const to = toBoard(clientX, clientY)
      if (item.kind === 'sticker') {
        const { far, angle } = grip(to)
        item.w = Math.round(Math.max(28, Math.min(800, from.w * far / first.far)))
        item.x = from.x + (from.w - item.w) / 2
        item.y = from.y + (from.w - item.w) / 2
        const turn = from.turn + angle - first.angle
        item.turn = Math.abs(turn) < 4 ? 0 : Math.round(turn)
      } else item.w = Math.round(Math.max(90, Math.min(1200, from.w + to.x - at.x)))
      put(node, item)
    },
    end() { commit() },
    cancel() { Object.assign(item, from); put(node, item) },
  }
}

const stamp = () => ({
  move() {},
  end({ clientX, clientY }) { (tool === 'note' ? addNote : addSticker)(toBoard(clientX, clientY)) },
})

function ink(event) {
  const at = toBoard(event.clientX, event.clientY), high = tool === 'high'
  // Lines are as thick on screen as they were drawn, however far the board is zoomed.
  const item = { id: newId(), kind: 'ink', x: Math.round(at.x), y: Math.round(at.y), color: colors[tool], w: +((high ? 22 : 4) / view.z).toFixed(1), points: [0, 0] }
  if (high) item.high = true
  const node = make(item)
  node.style.zIndex = items.length + 1
  surface.append(node)
  paint(node, item)
  return {
    move(event) {
      for (const { clientX, clientY } of event.getCoalescedEvents?.() ?? [event]) {
        const p = toBoard(clientX, clientY)
        item.points.push(+(p.x - item.x).toFixed(1), +(p.y - item.y).toFixed(1))
      }
      const path = line(item.points)
      for (const part of node.firstChild.children) part.setAttribute('d', path)
    },
    end() {
      node.remove()
      item.points = simplify(item.points, .7 / view.z)
      items.push(item)
      nodes.set(item.id, node)
      stick(item)
      commit()
    },
    cancel() { node.remove() },
  }
}

// Leaves out the points that make no difference to the line.
function simplify(p, least) {
  const keep = new Set([0, p.length - 2]), todo = [[0, p.length - 2]]
  while (todo.length) {
    const [a, b] = todo.pop()
    let most = least, at = null
    for (let i = a + 2; i < b; i += 2) {
      const far = distance(p[i], p[i + 1], p[a], p[a + 1], p[b], p[b + 1])
      if (far > most) { most = far; at = i }
    }
    if (at) { keep.add(at); todo.push([a, at], [at, b]) }
  }
  return [...keep].sort((a, b) => a - b).flatMap(i => [p[i], p[i + 1]])
}
// From a point to a piece of line.
function distance(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay
  const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

function erase(event) {
  const before = items
  const rub = ({ clientX, clientY }) => {
    const at = toBoard(clientX, clientY)
    for (const item of visible()) {
      if (item.kind !== 'ink') continue
      const on = item.on ? find(item.on) : { x: 0, y: 0 }, x = at.x - on.x - item.x, y = at.y - on.y - item.y
      const { points: p } = item, near = item.w / 2 + 8 / view.z
      let hit = Math.hypot(x - p[0], y - p[1]) < near
      for (let i = 0; !hit && i < p.length - 2; i += 2) hit = distance(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) < near
      if (!hit) continue
      items = items.filter(other => other !== item)
      nodes.get(item.id).remove()
      nodes.delete(item.id)
      play('tap')
    }
  }
  rub(event)
  return {
    move(event) { for (const step of event.getCoalescedEvents?.() ?? [event]) rub(step) },
    end() { commit() },
    cancel() { items = before; renderBoard() },
  }
}

// ---- Keyboard, dropping and pasting

const KEYS = { v: 'move', p: 'pen', h: 'high', e: 'erase', n: 'note', s: 'sticker' }
addEventListener('keydown', event => {
  if (board.hidden || $('dialog[open]') || $('#menu:popover-open') || event.target.matches('input, textarea')) {
    if (event.key === 'Escape' && editing) event.target.blur()
    return
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const item = tool === 'move' && find(chosen), step = event.shiftKey ? 40 : 8
  const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
  if (event.key === 'Escape') tool === 'move' ? choose(null) : use('move')
  else if (KEYS[event.key]) use(KEYS[event.key])
  else if (!item || event.target.closest('aside')) return
  else if (event.key === 'Delete' || event.key === 'Backspace') remove(item.id)
  else if (by && !event.target.closest('.float')) { item.x += by[0]; item.y += by[1]; commit('nudge ' + item.id); showItem(item) }
  else if (event.key === 'Enter' && event.target.matches('.item')) {
    if (item.kind === 'note') edit(item.id)
    else if (item.kind === 'draft') open(item.draft, item.as)
    else if (kindOf(item.image) === 'video') togglePlay(nodes.get(item.id).firstChild)
  } else return
  event.preventDefault()
})

board.ondragover = event => {
  if (![DRAGGED, 'Files'].some(type => event.dataTransfer.types.includes(type))) return
  event.preventDefault()
  event.stopPropagation()
}
board.ondrop = event => {
  event.preventDefault()
  event.stopPropagation()
  const at = toBoard(event.clientX, event.clientY), id = event.dataTransfer.getData(DRAGGED)
  if (id) placeDraft(id, at)
  mediaIn(event.dataTransfer).forEach((file, i) => addMedia(file, { x: at.x + i * 40, y: at.y + i * 40 }))
}
addEventListener('paste', event => {
  if (board.hidden || event.target.closest?.('input, textarea, dialog')) return
  mediaIn(event.clipboardData).forEach(file => addMedia(file))
})

// Drafts that were deleted before this visit can't come back.
read()
{
  const known = new Set(load().drafts.map(d => d.id))
  const gone = new Set(items.filter(item => item.kind === 'draft' && !known.has(item.draft)).map(item => item.id))
  if (gone.size) {
    items = items.filter(item => !gone.has(item.id) && !gone.has(item.on))
    stored = JSON.stringify({ items })
    localStorage.setItem(KEY, stored)
  }
}
use('move')
