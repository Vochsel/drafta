// The skills side of the page: a list, and an editor made of plain fields.
import { load, update, newId, addBlob } from './store.js'
import { LIMITS, nameOf, problems, filePath, skillFile, createSkill, findSkill, zipSkill } from './skills.js'
import { $, el, icon, fill, toast, copy } from './dom.js'
import { undoNext } from './history.js'
import { openMenu, menuPlace } from './menu.js'

const OUTLINE = {
  title: 'Tone of voice',
  description: 'How I sound in writing. Use it whenever you draft, rewrite or review a post or an email for me.',
  body: `## How I sound

- Plain and friendly, like talking to one person.
- Short sentences. One idea in each.

## I say

-

## I never say

-

## Examples of my writing

`,
}
const BIGGEST = 1e6

let selected = null
const openFiles = new Set()

const edit = (change, options) => update(data => {
  const skill = data.skills.find(s => s.id === selected)
  change(skill)
  skill.updated = Date.now()
}, options)

export const selectedSkill = () => selected
export const pickSkill = id => { selected = id }
export function selectSkill(id) {
  selected = id
  renderSkills()
}

let drawnList
export function renderSkills() {
  const skills = load().skills.toSorted((a, b) => b.updated - a.updated)
  if (!skills.some(s => s.id === selected)) selected = skills[0]?.id
  const skill = skills.find(s => s.id === selected)

  const drawn = JSON.stringify([selected, skills.map(s => [s.id, s.title, problems(s)[0]])])
  if (drawn !== drawnList) {
    drawnList = drawn
    const focused = $('#skill-list').contains(document.activeElement)
    $('#skill-list').replaceChildren(...skills.map(s => {
      const button = el('button', { onclick: () => selectSkill(s.id) },
        el('strong', {}, s.title.trim() || 'Untitled skill'), el('small', {}, problems(s)[0] ?? nameOf(s)))
      button.dataset.key = s.id
      if (s.id === selected) button.setAttribute('aria-current', 'true')
      return el('li', {}, button)
    }))
    if (focused) $('#skill-list [aria-current]')?.focus()
  }

  $('#skill').hidden = !skill
  $('#no-skills').hidden = !!skill
  if (!skill) return

  fill($('#skill-fields'), skill)
  fill($('#skill-more'), skill)
  $('#skill-name').textContent = nameOf(skill)
  $('#skill-length').textContent = `${skill.description.length} / ${LIMITS.description}`
  $('#skill-length').className = skill.description.length > LIMITS.description ? 'over' : ''
  $('#outline').hidden = !!(skill.title || skill.description || skill.body)
  rows($('#skill-links'), skill.links, newLink)
  rows($('#skill-files'), skill.files, newFile)
  for (const file of skill.files) {
    const row = $(`#skill-files [data-id="${file.id}"]`)
    row.querySelector('textarea')?.toggleAttribute('hidden', !openFiles.has(file.id))
    row.querySelector('.open')?.setAttribute('aria-expanded', openFiles.has(file.id))
  }

  const wrong = problems(skill)
  const twin = skills.some(s => s !== skill && nameOf(s) === nameOf(skill))
  $('#skill-status').textContent = wrong.length ? wrong.join(' ') : twin ? 'Another skill has the same name.' : 'Ready for your AI to use.'
  $('#download-skill').disabled = $('#copy-skill').disabled = wrong.length > 0
  if ($('#skill-preview').open) $('#skill-preview pre').textContent = skillFile(skill)
}

// Keeps the row of each link or file while its values change, so the cursor stays where it is.
function rows(parent, items, make) {
  const existing = new Map([...parent.children].map(row => [row.dataset.id, row]))
  const wanted = items.map(item => {
    const row = existing.get(item.id) ?? make(item)
    row.dataset.id = item.id
    return row
  })
  if (wanted.length !== parent.children.length || wanted.some((row, i) => row !== parent.children[i])) parent.replaceChildren(...wanted)
  items.forEach((item, i) => fill(wanted[i], item))
}

const input = (field, label, props) => {
  const node = el('input', { autocomplete: 'off', placeholder: label, ...props })
  node.dataset.field = field
  node.setAttribute('aria-label', label)
  return node
}
const remove = (list, label) => {
  const button = el('button', { className: 'quiet remove', title: label, onclick: ({ currentTarget }) => {
    const { id } = currentTarget.closest('[data-id]').dataset, back = undoNext()
    edit(skill => { skill[list] = skill[list].filter(item => item.id !== id) })
    toast(list === 'files' ? 'File removed' : 'Link removed', back)
  } }, icon('i-close'))
  button.setAttribute('aria-label', label)
  return button
}

const newLink = () => el('li', {}, el('div', {},
  input('title', 'What it is'), input('url', 'https://', { type: 'url', inputMode: 'url' }), remove('links', 'Remove link')))

function newFile(file) {
  const row = el('li', {}, el('div', {}, input('path', 'File name', { className: 'path', spellcheck: false }), input('note', 'What it is for')))
  if (file.data) row.firstChild.append(remove('files', 'Remove file'))
  else {
    const open = el('button', { className: 'open', onclick: () => {
      openFiles.has(file.id) ? openFiles.delete(file.id) : openFiles.add(file.id)
      renderSkills()
    } }, 'Edit')
    row.firstChild.append(open, remove('files', 'Remove file'))
    const text = el('textarea', { placeholder: 'What the file says' })
    text.dataset.field = 'text'
    text.setAttribute('aria-label', 'File text')
    row.append(text)
  }
  return row
}

$('#skill').addEventListener('input', ({ target }) => {
  const { field } = target.dataset
  if (!field) return
  const list = target.closest('ul')?.dataset.list, id = target.closest('[data-id]')?.dataset.id
  edit(skill => { (list ? skill[list].find(item => item.id === id) : skill)[field] = target.value }, { key: `${id} ${field}` })
})
// Paths are tidied once you are done typing them.
$('#skill-files').addEventListener('change', ({ target }) => {
  if (target.dataset.field !== 'path') return
  const { id } = target.closest('[data-id]').dataset
  edit(skill => { skill.files.find(f => f.id === id).path = filePath(skill, target.value, id) })
})

export function newSkill() {
  const empty = load().skills.find(s => !s.title && !s.description && !s.body && !s.files.length && !s.links.length)
  selectSkill(empty?.id ?? createSkill().id)
  $('#skill-title').focus()
}
$('#first-skill').onclick = newSkill
$('#outline').onclick = () => {
  edit(skill => Object.assign(skill, OUTLINE))
  $('#skill-body').focus()
}

$('#add-link').onclick = () => {
  edit(skill => skill.links.push({ id: newId(), title: '', url: '' }))
  $('#skill-links li:last-child input').focus()
}
$('#write-file').onclick = () => {
  const id = newId()
  openFiles.add(id)
  edit(skill => skill.files.push({ id, path: filePath(skill, 'notes.md'), note: '', text: '' }))
  $('#skill-files li:last-child input').select()
}
$('#add-files').onclick = () => $('#skill-upload').click()
$('#skill-upload').onchange = async ({ target }) => {
  const files = [...target.files]
  target.value = ''
  addFiles(files)
}

async function addFiles(files) {
  const id = selected
  for (const file of files) {
    if (file.size > BIGGEST) { toast(`${file.name} is over 1 MB, which is too big to keep in the browser`); continue }
    const kept = { id: newId(), note: '' }
    const text = await readText(file)
    const data = text == null && await readData(file)
    update(all => {
      const skill = all.skills.find(s => s.id === id)
      if (text == null) kept.data = addBlob(data)
      else kept.text = text
      skill.files.push({ ...kept, path: filePath(skill, file.name) })
      skill.updated = Date.now()
    })
  }
}

// Null when the file is something else than text.
async function readText(file) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    return text.includes('\0') ? null : text
  } catch { return null }
}
const readData = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

$('#skill').ondragover = event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }
$('#skill').ondrop = event => {
  if (!event.dataTransfer.files.length) return
  event.preventDefault()
  event.stopPropagation()
  addFiles([...event.dataTransfer.files])
}

$('#skill-preview').ontoggle = () => renderSkills()
const copySkill = skill => {
  const files = skill.files.filter(f => !f.data).map(f => `<file path="${f.path}">\n${f.text}\n</file>`)
  copy([`Follow this skill when you write for me.\n\n<skill>\n${skillFile(skill)}</skill>`, ...files].join('\n\n'), 'Copied. Paste it into your AI.')
}
const downloadSkill = skill => {
  const link = el('a', { href: URL.createObjectURL(zipSkill(skill)), download: nameOf(skill) + '.zip' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
const deleteSkill = ({ id }) => {
  const back = undoNext()
  update(data => { data.skills = data.skills.filter(s => s.id !== id) })
  toast('Skill deleted', back)
}
$('#copy-skill').onclick = () => copySkill(findSkill(selected))
$('#download-skill').onclick = () => downloadSkill(findSkill(selected))
$('#delete-skill').onclick = () => deleteSkill(findSkill(selected))

$('#skill-list').oncontextmenu = event => {
  const button = event.target.closest('button'), skill = button && findSkill(button.dataset.key)
  if (!skill) return
  event.preventDefault()
  const ready = !problems(skill).length
  openMenu(menuPlace(event, button), [
    { label: 'Edit', icon: 'i-edit', run: () => { selectSkill(skill.id); $('#skill-title').focus() } },
    ...ready ? [
      { label: 'Copy for AI', icon: 'i-spark', run: () => copySkill(skill) },
      { label: 'Download', icon: 'i-download', run: () => downloadSkill(skill) },
    ] : [],
    null,
    { label: 'Delete', icon: 'i-trash', danger: true, run: () => deleteSkill(skill) },
  ], nameOf(skill))
}
