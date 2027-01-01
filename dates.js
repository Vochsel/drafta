// The day, and maybe the time, a draft is planned for, and Drafta's own picker for it.
// Kept as "2027-01-05" or "2027-01-05T09:00", in the user's own time zone.
import { $, el } from './dom.js'
import { place } from './menu.js'
import { play } from './juice.js'

const two = n => String(n).padStart(2, '0')
const keyOf = date => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
const read = when => new Date(when.length > 10 ? when : when + 'T00:00')
const timed = when => when.length > 10

const thisYear = date => date.getFullYear() === new Date().getFullYear()
const write = (when, options, language) => read(when).toLocaleString(language, { ...options, ...thisYear(read(when)) ? {} : { year: 'numeric' } })

// For Drafta itself, in the user's own language.
// The year only matters when the date isn't close.
export const shortDate = when =>
  read(when).toLocaleDateString([], { day: 'numeric', month: 'short', ...Math.abs(read(when) - Date.now()) > 15e9 ? { year: 'numeric' } : {} })
// The day of a moment, in the user's time zone.
export const dayOf = time => new Date(time).toLocaleDateString('sv')
export const fullDate = when => write(when, { weekday: 'short', day: 'numeric', month: 'short', ...timed(when) ? { hour: 'numeric', minute: '2-digit' } : {} }, [])

// The previews are in English, each with its platform's way of writing a date.
export const postDate = {
  short: when => write(when, { month: 'short', day: 'numeric' }, 'en-US'),
  long: when => write(when, { month: 'long', day: 'numeric' }, 'en-US'),
  time: when => postDate.long(when) + (timed(when) ? ' at ' + read(when).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''),
  year: when => read(when).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
}

const picker = $('#dates')
let from, picked, focused, change

// Calls onChange with each new value, and with undefined to remove it.
export function openDates(button, when, onChange) {
  if (picker.matches(':popover-open')) return picker.hidePopover()
  from = button
  picked = when
  change = onChange
  focused = when ? read(when) : new Date()
  draw()
  picker.showPopover()
  play('open')
  place(picker, button.getBoundingClientRect())
  button.setAttribute('aria-expanded', 'true')
  picker.querySelector('.days [tabindex="0"]').focus()
  const list = picker.querySelector('.times'), time = list.querySelector('[aria-pressed=true]:not(:first-child)') ?? list.querySelector('[data-time="09:00"]')
  list.scrollTo(time.offsetLeft - 8, time.offsetTop - 60)
}

function set(value) {
  picked = value
  change(value)
}

const firstDay = () => {
  try {
    const locale = new Intl.Locale(navigator.language)
    return (locale.getWeekInfo?.() ?? locale.weekInfo).firstDay % 7
  } catch { return 1 }
}

function draw() {
  const day = picked?.slice(0, 10), today = keyOf(new Date())
  const year = focused.getFullYear(), month = focused.getMonth(), start = firstDay()
  const first = new Date(year, month, 1), before = (first.getDay() - start + 7) % 7
  const weeks = Math.ceil((before + new Date(year, month + 1, 0).getDate()) / 7)
  picker.querySelector('.month').textContent = first.toLocaleDateString([], { month: 'long', year: 'numeric' })
  picker.querySelector('.names').replaceChildren(...Array.from({ length: 7 }, (_, i) =>
    el('span', {}, new Date(2023, 0, 1 + start + i).toLocaleDateString([], { weekday: 'narrow' }))))
  picker.querySelector('.days').replaceChildren(...Array.from({ length: weeks * 7 }, (_, i) => {
    const date = new Date(year, month, 1 - before + i), key = keyOf(date)
    const button = el('button', { type: 'button', tabIndex: key === keyOf(focused) ? 0 : -1, onclick: () => pickDay(date) }, date.getDate())
    button.dataset.day = key
    button.setAttribute('aria-label', date.toLocaleDateString([], { dateStyle: 'full' }))
    button.setAttribute('aria-pressed', key === day)
    if (key === today) button.setAttribute('aria-current', 'date')
    button.classList.toggle('other', date.getMonth() !== month)
    return button
  }))
  const time = picked?.slice(11) ?? ''
  const list = picker.querySelector('.times'), slots = ['', ...Array.from({ length: 48 }, (_, i) => `${two(i >> 1)}:${i % 2 ? '30' : '00'}`)]
  if (!list.children.length) list.append(...slots.map(slot => {
    const button = el('button', { type: 'button', onclick: () => pickTime(slot) },
      slot ? new Date(`2023-01-01T${slot}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Any time')
    button.dataset.time = slot
    return button
  }))
  for (const button of list.children) button.setAttribute('aria-pressed', button.dataset.time === time)
  picker.querySelector('.remove').disabled = !picked
}

function pickDay(date) {
  const time = picked?.slice(10) ?? ''
  focused = date
  set(keyOf(date) + time)
  play('pop')
  draw()
  focusDay()
}
// A time without a day is for today.
function pickTime(slot) {
  set((picked?.slice(0, 10) ?? keyOf(new Date())) + (slot && 'T' + slot))
  play('tap')
  draw()
}
const focusDay = () => picker.querySelector('.days [tabindex="0"]').focus()
function turn(months) {
  // The 31st becomes the last day of a shorter month.
  const last = new Date(focused.getFullYear(), focused.getMonth() + months + 1, 0).getDate()
  focused = new Date(focused.getFullYear(), focused.getMonth() + months, Math.min(focused.getDate(), last))
  draw()
}

picker.querySelector('.back').onclick = () => { turn(-1); play('tap') }
picker.querySelector('.on').onclick = () => { turn(1); play('tap') }
picker.querySelector('.today').onclick = () => pickDay(new Date())
picker.querySelector('.remove').onclick = () => {
  set(undefined)
  play('remove')
  picker.hidePopover()
}
picker.querySelector('.days').onkeydown = event => {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
  if (by) focused = new Date(focused.getFullYear(), focused.getMonth(), focused.getDate() + by)
  else if (event.key === 'PageUp' || event.key === 'PageDown') turn(event.key === 'PageUp' ? -1 : 1)
  else return
  event.preventDefault()
  draw()
  focusDay()
}
picker.addEventListener('toggle', ({ newState }) => {
  if (newState === 'open') return
  from.setAttribute('aria-expanded', 'false')
  if (picker.contains(document.activeElement) || document.activeElement === document.body) from.focus({ preventScroll: true })
})
addEventListener('resize', () => picker.matches(':popover-open') && picker.hidePopover())
