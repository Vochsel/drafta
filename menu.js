// Drafta's own menus, for choosing something or for a right-click.
// An item is { label, icon, checked, danger, run }, or the same with stay to tick several, or { label, items } for a menu inside it, or null for a line.
import { $, el, icon } from './dom.js'
import { play } from './juice.js'

const menu = $('#menu')
let from

// at is the button that opens it, or { x, y }.
export function openMenu(at, items, title) {
  const button = at instanceof Element ? at : null
  if (button && menu.matches(':popover-open') && from === button) return menu.hidePopover()
  from = button ?? document.activeElement
  fillMenu(items, title)
  if (!menu.matches(':popover-open')) menu.showPopover()
  play('open')
  place(menu, button?.getBoundingClientRect(), at)
  button?.setAttribute('aria-expanded', 'true')
}

// Puts something under a button's box, or at a point, wherever there is room.
export function place(node, box, at) {
  const { offsetWidth: width, offsetHeight: height } = node, gap = 8
  const x = box ? box.right - width < gap ? box.left : box.right - width : at.x + width > innerWidth - gap ? at.x - width : at.x
  const under = box ? box.bottom + 6 : at.y
  const y = under + height <= innerHeight - gap ? under : (box ? box.top - 6 : at.y) - height
  node.style.left = Math.max(gap, Math.min(x, innerWidth - width - gap)) + 'px'
  node.style.top = Math.max(gap, Math.min(y, innerHeight - height - gap)) + 'px'
}

// Where a right-click's menu goes. The keyboard's menu key gives no useful position.
export function menuPlace(event, node) {
  if (event.pointerType !== '' && (event.clientX || event.clientY)) return { x: event.clientX, y: event.clientY }
  const { left, bottom } = node.getBoundingClientRect()
  return { x: left + 30, y: bottom }
}

function fillMenu(items, title) {
  menu.setAttribute('aria-label', title ?? 'Menu')
  const some = items.some(item => item?.checked !== undefined)
  menu.replaceChildren(...items.map(item => {
    if (!item) return el('hr')
    const button = el('button', { className: item.danger ? 'danger' : '', tabIndex: -1, onclick: event => {
      event.stopPropagation()
      if (item.items) { play('tap'); return fillMenu(item.items, item.label) }
      play('tap')
      if (item.stay) {
        item.checked = !item.checked
        button.setAttribute('aria-checked', item.checked)
        button.querySelector('.icon').replaceWith(icon(item.checked ? 'i-check' : 'i-none'))
        return item.run(item.checked)
      }
      menu.hidePopover()
      item.run()
    } }, some ? icon(item.checked ? 'i-check' : 'i-none') : '', item.icon ? icon(item.icon) : '', el('span', {}, item.label), item.items ? icon('i-next') : '')
    button.setAttribute('role', item.checked === undefined ? 'menuitem' : item.stay ? 'menuitemcheckbox' : 'menuitemradio')
    if (item.checked !== undefined) button.setAttribute('aria-checked', item.checked)
    if (item.items) button.setAttribute('aria-haspopup', 'menu')
    return button
  }))
  if (menu.matches(':popover-open')) focusItem()
}
const focusItem = () => (menu.querySelector('[aria-checked=true]') ?? menu.querySelector('button'))?.focus()

menu.addEventListener('toggle', ({ newState }) => {
  if (newState === 'open') return focusItem()
  if (from?.id) from.setAttribute('aria-expanded', 'false')
  if (menu.contains(document.activeElement) || document.activeElement === document.body) from?.isConnected && from.focus({ preventScroll: true })
})
menu.onkeydown = event => {
  const buttons = [...menu.querySelectorAll('button')], at = buttons.indexOf(document.activeElement)
  const to = { ArrowDown: (at + 1) % buttons.length, ArrowUp: (at - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key]
  if (to !== undefined) buttons[to].focus()
  else if (event.key === 'ArrowRight' && document.activeElement.ariaHasPopup) document.activeElement.click()
  else if (event.key === 'Tab') menu.hidePopover()
  else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && event.key !== ' ')
    [...buttons.slice(at + 1), ...buttons].find(b => b.textContent.toLowerCase().startsWith(event.key.toLowerCase()))?.focus()
  else return
  event.preventDefault()
}
menu.onpointermove = ({ target }) => target.closest('button')?.focus({ preventScroll: true })
menu.oncontextmenu = event => event.preventDefault()
addEventListener('resize', () => menu.matches(':popover-open') && menu.hidePopover())
