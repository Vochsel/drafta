// Small movements and sounds. Nothing here is needed for the site to work, and typing never waits for it.
import { $, el } from './dom.js'

const still = matchMedia('(prefers-reduced-motion: reduce)')
const SPRING = 'linear(0, .35 12%, .8 26%, 1.040 40%, 1.090 50%, 1.050 62%, .99 78%, 1)'

// Sounds are made on the spot, so there are no files to load.
// Each is a list of notes: [frequency, start, length, loudness, ends at frequency, shape].
const SOUNDS = {
  tap: [[520, 0, .05, .25, 420]],
  pop: [[320, 0, .09, .6, 760], [990, .07, .12, .25]],
  copy: [[784, 0, .12, .4], [1175, .08, .22, .4], [1568, .16, .3, .2]],
  save: [[587, 0, .1, .4], [880, .09, .25, .4]],
  remove: [[420, 0, .16, .5, 140]],
  undo: [[260, 0, .14, .5, 620]],
  open: [[380, 0, .07, .35, 560]],
  close: [[560, 0, .07, .35, 380]],
  drop: [[210, 0, .09, .7, 120], [640, .02, .05, .15]],
  over: [[220, 0, .09, .35, 0, 'triangle'], [196, .1, .14, .35, 0, 'triangle']],
  giggle: [[880, 0, .07, .3, 1100], [990, .08, .07, .3, 1240], [1175, .16, .12, .3, 1480]],
}
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319] // One note for each tab.

let audio, played
export const soundOn = () => localStorage.getItem('drafta-sound') !== 'off'
export function setSound(on) {
  localStorage.setItem('drafta-sound', on ? 'on' : 'off')
  if (on) play('save')
}

export function play(name) {
  played = true
  // Browsers only allow sound once the user has done something.
  if (!soundOn() || !navigator.userActivation?.hasBeenActive) return
  const notes = typeof name === 'number' ? [[SCALE[name % SCALE.length], 0, .11, .3]] : SOUNDS[name]
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
    for (const [from, start, length, loudness, to, shape = 'sine'] of notes) {
      const at = audio.currentTime + start
      const tone = audio.createOscillator(), level = audio.createGain()
      tone.type = shape
      tone.frequency.setValueAtTime(from, at)
      if (to) tone.frequency.exponentialRampToValueAtTime(to, at + length)
      level.gain.setValueAtTime(0, at)
      level.gain.linearRampToValueAtTime(loudness * .16, at + .006)
      level.gain.exponentialRampToValueAtTime(.0001, at + length)
      tone.connect(level).connect(audio.destination)
      tone.start(at)
      tone.stop(at + length + .02)
    }
  } catch { /* No sound, then. */ }
}

// A button that has no sound of its own gets a soft tap.
addEventListener('click', () => { played = false }, true)
addEventListener('click', ({ target }) => {
  if (!played && target.closest?.('button, summary') && !target.closest('#post, #copy, #copy-ai, #menu, #dates, #date, #board-undo, #board-redo')) play('tap')
})

const move = (node, frames, options) => still.matches ? null : node?.animate(frames, options)

export const enter = (node, { x = 0, y = 10, delay = 0 } = {}) =>
  move(node, [{ opacity: 0, translate: `${x}px ${y}px` }, { opacity: 1, translate: '0 0' }], { duration: 260, delay, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' })

// From where it was to where it is now.
export const slide = (node, from) => move(node, [{ translate: `0 ${from}px` }, { translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' })

export const pop = node => move(node, [{ scale: .8 }, { scale: 1 }], { duration: 420, easing: SPRING })

export const shake = node =>
  move(node, [0, -5, 5, -3, 3, 0].map(x => ({ translate: `${x}px 0` })), { duration: 320 })

export const hop = (node = $('h1 .mascot')) => move(node, [
  { translate: '0 0', scale: '1 1' }, { translate: '0 1px', scale: '1.120 .86', offset: .18 },
  { translate: '0 -9px', scale: '.94 1.080', rotate: '-7deg', offset: .5 }, { translate: '0 1px', scale: '1.080 .92', offset: .82 }, { translate: '0 0', scale: '1 1' },
], { duration: 520, easing: 'ease-in-out' })

// Slides the highlight of a row of buttons from the one that had it to the one that has it now.
const lit = new WeakMap()
export function glide(row) {
  const now = [...row.children].find(button => button.getAttribute('aria-pressed') === 'true')
  const before = lit.get(row)
  lit.set(row, now)
  if (!now || !before || before === now || !before.isConnected) return
  const from = before.getBoundingClientRect(), to = now.getBoundingClientRect()
  if (still.matches || !from.width || !to.width) return
  now.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})` }, { transform: 'none' }],
    { duration: 340, easing: 'cubic-bezier(.3, 1.300, .5, 1)', pseudoElement: '::before' })
}

const PAPER = ['var(--brand)', 'var(--fold)', '#5b5fe0', '#ff9c7a', '#5fd3a6']
export function confetti(node, count = 18) {
  if (still.matches) return
  const { left, top, width } = node.getBoundingClientRect()
  const box = el('div', { className: 'confetti' })
  for (let i = 0; i < count; i++) {
    const bit = el('i')
    const angle = -Math.PI * (.12 + .76 * i / (count - 1)), far = 60 + Math.random() * 70
    const x = Math.cos(angle) * far * 1.300, y = Math.sin(angle) * far, turn = (Math.random() - .5) * 900
    bit.style.cssText = `left:${left + width * (.2 + .6 * Math.random())}px;top:${top + 6}px;background:${PAPER[i % PAPER.length]};border-radius:${i % 3 ? 2 : 9}px`
    bit.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${x}px, ${y}px) rotate(${turn / 2}deg)`, opacity: 1, offset: .4, easing: 'ease-in' },
      { transform: `translate(${x * 1.300}px, ${y + 150}px) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(.1, .8, .3, 1)', fill: 'forwards' })
    box.append(bit)
  }
  document.body.append(box)
  setTimeout(() => box.remove(), 1300)
}

// Turns the button's icon into a tick for a moment.
export function tick(button) {
  const use = button.querySelector('use')
  use.dataset.was ??= use.getAttribute('href')
  use.setAttribute('href', '#i-check')
  pop(use.parentNode)
  clearTimeout(button.ticking)
  button.ticking = setTimeout(() => use.setAttribute('href', use.dataset.was), 1400)
}

// New colours spread out from where they were picked.
export function reveal(change, { x, y } = {}) {
  if (still.matches || !document.startViewTransition || !x) return change()
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(change).ready.then(() => document.documentElement.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
    { duration: 480, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {})
}

// The mascot looks at the pointer, and likes being clicked.
let looking
addEventListener('pointermove', ({ clientX, clientY, pointerType }) => {
  if (looking || still.matches || pointerType !== 'mouse') return
  looking = requestAnimationFrame(() => {
    looking = null
    const mascot = $('h1 .mascot'), { left, top, width } = mascot.getBoundingClientRect()
    const x = clientX - left - width / 2, y = clientY - top - width / 2, far = Math.max(60, Math.hypot(x, y))
    mascot.style.setProperty('--look', `${(x / far * 3).toFixed(1)}px ${(y / far * 3).toFixed(1)}px`)
  })
}, { passive: true })
$('h1 .mascot').addEventListener('click', () => { hop(); play('giggle') })
