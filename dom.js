// Small helpers for building the page.

export const $ = selector => document.querySelector(selector)

export const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

export const icon = name => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.innerHTML = `<use href="#${name}"/>`
  svg.classList.add('icon', name)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}

export function fill(parent, values) {
  for (const input of parent.querySelectorAll('[data-field]')) {
    const value = values[input.dataset.field] ?? ''
    // Setting value moves the cursor, so leave it alone when nothing changed.
    if (input.value !== value) input.value = value
  }
}

let toastTimer
export function toast(message, back) {
  // An open window covers the rest of the page, so the message goes inside it.
  ;($('dialog[open]') ?? document.body).append($('#toast'))
  const [text, button] = $('#toast').children
  text.textContent = message
  button.hidden = !back
  button.onclick = () => { $('#toast').hidden = true; back(); dispatchEvent(new Event('drafta-undo')) }
  $('#toast').hidden = true // Starts its entrance again.
  $('#toast').offsetWidth
  $('#toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('#toast').hidden = true }, back ? 8000 : 3000)
}

export const copy = async (text, message, html) => {
  const part = (type, content) => ({ [type]: new Blob([content], { type }) })
  try {
    if (html) await navigator.clipboard.write([new ClipboardItem({ ...part('text/plain', text), ...part('text/html', html) })])
    else await navigator.clipboard.writeText(text)
    toast(message)
    return true
  }
  catch { toast('The browser blocked copying') }
}

export const FULL = 'Not saved: browser storage is full. Remove an image or an old draft.'

// localStorage holds about 5 MB, so images are scaled down before saving.
export async function shrink(file, size) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, size / Math.min(bitmap.width, bitmap.height))
  const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}
