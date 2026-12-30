// The strings on the board that join the cards of a sequence. They hang, swing and get longer by simple physics:
// a row of points that keep their speed, fall, and are pulled back to the right distance from each other.
import { $ } from './dom.js'

const SVG = 'http://www.w3.org/2000/svg'
const POINTS = 18, STEP = 1 / 120, FALL = 2200 * STEP * STEP, KEEP = .987, FASTEST = 45
const still = matchMedia('(prefers-reduced-motion: reduce)')
const layer = document.createElementNS(SVG, 'svg')
layer.id = 'strings'
layer.setAttribute('aria-hidden', 'true')
$('#surface').append(layer)

const strings = new Map() // By the ids of both cards.
let frame = null, before = 0, owed = 0

// A smooth line through points, given as [x, y, x, y, …].
export function line(p) {
  if (p.length < 4) return `M${p[0]} ${p[1]}h0`
  let path = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2) path += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`
  return path + `L${p.at(-2)} ${p.at(-1)}`
}

// Where the string is pinned to both cards, within each card: on the sides that face each other.
function pins(a, b) {
  const edge = 30
  if (b.x >= a.x + a.w || a.x >= b.x + b.w || (b.y < a.y + a.h && a.y < b.y + b.h)) {
    const after = b.x + b.w / 2 >= a.x + a.w / 2
    return [{ x: after ? a.w : 0, y: Math.min(edge, a.h / 2) }, { x: after ? 0 : b.w, y: Math.min(edge, b.h / 2) }]
  }
  const under = b.y > a.y
  return [{ x: a.w / 2, y: under ? a.h : 0 }, { x: b.w / 2, y: under ? 0 : b.h }]
}

// pairs is a list of { id, a, b }, with the boxes of two cards. Call it whenever one of them may have changed.
export function tie(pairs) {
  const now = new Set(pairs.map(pair => pair.id))
  for (const [id, { node }] of strings) if (!now.has(id)) { node.remove(); strings.delete(id) }
  let moved = false
  for (const { id, a, b } of pairs) {
    let string = strings.get(id)
    const [from, to] = pins(a, b)
    if (!string) {
      const node = document.createElementNS(SVG, 'g')
      node.innerHTML = '<path class="shade"/><path/><path class="twist"/><circle/><circle/>'
      layer.append(node)
      string = { node, from: { ...from }, to: { ...to } }
      strings.set(id, string)
    }
    const boxes = [a, b, from, to].map(o => [o.x, o.y]).join()
    if (string.boxes === boxes) continue
    moved = true
    Object.assign(string, { boxes, a, b, ends: [from, to], calm: 0 })
    if (still.matches) rest(string)
    else if (!string.now) { // Starts tight, and then drops.
      place(string)
      string.length = string.far
      string.now = Array.from({ length: POINTS }, (_, i) => between(string, i / (POINTS - 1)))
      string.was = string.now.map(p => ({ ...p }))
    }
  }
  if (moved && !still.matches && !frame) { before = 0; frame = requestAnimationFrame(run) }
}

const between = ({ start, end }, t) => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t })

// Where both pins are now, and how long the string should be. One that goes straight down needs little to spare.
function place(string) {
  const { a, b, from, to } = string
  const start = string.start = { x: a.x + from.x, y: a.y + from.y }, end = string.end = { x: b.x + to.x, y: b.y + to.y }
  const far = string.far = Math.max(1, Math.hypot(end.x - start.x, end.y - start.y))
  string.want = far + (24 + far * .06) * (.12 + .88 * Math.abs(end.x - start.x) / far)
}

// Without motion, it hangs where it would come to rest, near enough.
function rest(string) {
  const [from, to] = string.ends
  string.from = { ...from }
  string.to = { ...to }
  place(string)
  const sag = Math.sqrt(.375 * string.far * (string.want - string.far))
  string.now = Array.from({ length: POINTS }, (_, i) => {
    const t = i / (POINTS - 1), p = between(string, t)
    return { x: p.x, y: p.y + sag * 4 * t * (1 - t) }
  })
  string.was = string.now.map(p => ({ ...p }))
  string.length = string.want
  draw(string)
}

function run(time) {
  // After a pause it goes on from where it was, rather than catching up.
  owed = Math.min(owed + (before ? (time - before) / 1000 : STEP), .05)
  before = time
  let busy = false
  const steps = Math.floor(owed / STEP)
  owed -= steps * STEP
  for (const string of strings.values()) {
    if (string.calm > 40) continue
    let most = 0
    for (let i = 0; i < steps; i++) most = Math.max(most, step(string))
    if (steps) string.calm = most < .04 ? string.calm + 1 : 0
    draw(string)
    busy = true
  }
  frame = busy ? requestAnimationFrame(run) : null
}

// Returns how far the point that moved most went.
function step(string) {
  const { now, was, ends } = string
  // A pin that changes sides slides there.
  for (const [pin, to] of [[string.from, ends[0]], [string.to, ends[1]]]) {
    pin.x += (to.x - pin.x) * .1
    pin.y += (to.y - pin.y) * .1
  }
  place(string)
  // It gives when it is pulled, and slowly gathers up what is loose.
  string.length = Math.max(string.far * 1.002, string.length + (string.want - string.length) * (string.length < string.want ? .06 : .012))
  const old = now.map(p => ({ x: p.x, y: p.y })), last = POINTS - 1, gap = string.length / last
  for (let i = 1; i < last; i++) {
    const p = now[i]
    let vx = (p.x - was[i].x) * KEEP, vy = (p.y - was[i].y) * KEEP
    const speed = Math.hypot(vx, vy)
    if (speed > FASTEST) { vx *= FASTEST / speed; vy *= FASTEST / speed }
    p.x += vx
    p.y += vy + FALL
  }
  Object.assign(now[0], string.start)
  Object.assign(now[last], string.end)
  for (let round = 0; round < 24; round++) {
    for (let i = 0; i < last; i++) {
      const p = now[i], q = now[i + 1], dx = q.x - p.x, dy = q.y - p.y, far = Math.hypot(dx, dy) || 1
      const pull = (far - gap) / far, mine = i === 0 ? 0 : i + 1 === last ? 1 : .5
      p.x += dx * pull * mine
      p.y += dy * pull * mine
      q.x -= dx * pull * (i + 1 === last ? 0 : 1 - mine)
      q.y -= dy * pull * (i + 1 === last ? 0 : 1 - mine)
    }
  }
  string.was = old
  return Math.max(...now.map((p, i) => Math.abs(p.x - old[i].x) + Math.abs(p.y - old[i].y)))
}

function draw({ node, now }) {
  const path = line(now.flatMap(p => [+p.x.toFixed(1), +p.y.toFixed(1)]))
  const [shade, main, twist, ...ends] = node.children
  for (const part of [shade, main, twist]) part.setAttribute('d', path)
  for (const [i, p] of [now[0], now.at(-1)].entries()) {
    ends[i].setAttribute('cx', p.x.toFixed(1))
    ends[i].setAttribute('cy', p.y.toFixed(1))
  }
}

// Brushing past a string moves it. All in places on the board.
export function brush(x, y, dx, dy, near) {
  if (still.matches) return
  const far = Math.hypot(dx, dy)
  if (!far) return
  const push = Math.min(far, 16) / far * .35
  for (const string of strings.values()) {
    let hit = false
    string.now.forEach((p, i) => {
      const close = 1 - Math.hypot(p.x - x, p.y - y) / near
      if (close <= 0 || !string.was[i]) return
      string.was[i].x -= dx * push * close
      string.was[i].y -= dy * push * close
      hit = true
    })
    if (hit) string.calm = 0
    if (hit && !frame) { before = 0; frame = requestAnimationFrame(run) }
  }
}
