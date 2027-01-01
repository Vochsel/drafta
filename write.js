// The Draft tab: a rich text editor for the main version.
import { Editor, StarterKit, Placeholder, EditorState, Slice, generateHTML } from './tiptap.js'
import { toPlain, fromPlain, docOf } from './rich.js'
import { $ } from './dom.js'

let shown = {} // The draft in the editor: its id, text and formatting.
let changed = () => {}
const kit = StarterKit.configure({
  undoRedo: false, // The site has its own, see history.js.
  code: false, codeBlock: false, horizontalRule: false, trailingNode: false,
  heading: { levels: [2] },
  link: { openOnClick: false, defaultProtocol: 'https' },
})

const editor = new Editor({
  element: $('#text'),
  extensions: [kit, Placeholder.configure({ placeholder: 'Write your post…' })],
  editorProps: {
    attributes: { 'aria-label': 'Draft text', role: 'textbox', 'aria-multiline': 'true' },
    // Every line is a paragraph, so blank lines have to survive copying and pasting.
    clipboardTextParser: (text, _, plain, view) => Slice.maxOpen(view.state.schema.nodeFromJSON(fromPlain(text)).content),
    clipboardTextSerializer: slice => toPlain({ type: 'doc', content: slice.content.toJSON() ?? [] }),
    transformPastedHTML: spaced,
  },
  onUpdate() {
    const doc = editor.getJSON(), text = toPlain(doc)
    const rich = editor.schema.nodeFromJSON(fromPlain(text)).eq(editor.state.doc) ? undefined : doc
    shown = { ...shown, text, rich: JSON.stringify(rich) }
    changed(text, rich)
  },
  onTransaction: renderTools,
})

// Paragraphs from other apps have a gap between them. Here that is an empty line.
function spaced(html) {
  if (html.includes('data-pm-slice')) return html
  const page = new DOMParser().parseFromString(html, 'text/html')
  for (const p of page.querySelectorAll('p + p')) {
    const before = p.previousElementSibling
    if (p.style.marginTop.startsWith('0') || !p.textContent.trim() || !before.textContent.trim() || p.closest('li')) continue
    p.before(page.createElement('p'))
  }
  return page.body.innerHTML
}

export function renderWrite(draft) {
  const rich = JSON.stringify(draft.rich)
  if (draft.id === shown.id && draft.text === shown.text && rich === shown.rich) return
  const shownBefore = shown.id
  shown = { id: draft.id, text: draft.text, rich }
  const same = draft.id === shownBefore
  let doc
  try {
    doc = editor.schema.nodeFromJSON(docOf(draft))
    doc.check()
  } catch { doc = editor.schema.nodeFromJSON(fromPlain(draft.text)) }
  // A new state, so that undo never brings back the text of another draft.
  const { state } = editor, end = same && state.doc.content.findDiffEnd(doc.content)
  editor.view.updateState(EditorState.create({ doc, plugins: state.plugins }))
  // The cursor stays with what changed.
  if (end) editor.commands.setTextSelection(Math.max(end.b, doc.content.findDiffStart(state.doc.content) ?? 0))
  renderTools()
}

export const onWrite = listener => { changed = listener }
export function focusWrite() {
  editor.commands.setTextSelection(editor.state.doc.content.size)
  editor.view.focus()
}

// The HTML that goes along with copied text. LinkedIn drops the blank lines of plain text, and of divs. Email apps
// put a gap around paragraphs, unless they have no margin.
const line = html => `<p style="margin:0">${html || '<br>'}</p>`
export const linesOf = text => text.split(/\r\n?|\n/).map(part => line(part.replace(/&/g, '&amp;').replace(/</g, '&lt;'))).join('')
export function htmlOf(draft) {
  if (!draft.rich) return linesOf(draft.text)
  return generateHTML(docOf(draft), [kit]).replace(/<p>(.*?)<\/p>/gs, (_, html) => line(html))
}

const TOOLS = {
  bold: ['bold', chain => chain.toggleBold()],
  italic: ['italic', chain => chain.toggleItalic()],
  strike: ['strike', chain => chain.toggleStrike()],
  heading: ['heading', chain => chain.toggleHeading({ level: 2 })],
  bullets: ['bulletList', chain => chain.toggleBulletList()],
  numbers: ['orderedList', chain => chain.toggleOrderedList()],
  quote: ['blockquote', chain => chain.toggleBlockquote()],
  link: ['link', null],
}

function renderTools() {
  for (const button of $('#tools').children) button.setAttribute('aria-pressed', editor.isActive(TOOLS[button.dataset.tool][0]))
}

// Keeps the selection in the text.
$('#tools').onmousedown = event => event.preventDefault()
$('#tools').onclick = ({ target }) => {
  const tool = target.closest('button')?.dataset.tool
  if (!tool) return
  if (tool === 'link') return openLinkForm()
  editor.view.focus()
  TOOLS[tool][1](editor.chain()).run()
}

const form = $('#link-form'), address = $('#link-form input')
function openLinkForm() {
  editor.commands.extendMarkRange('link')
  address.value = editor.getAttributes('link').href ?? ''
  form.hidden = false
  address.select()
}
form.onsubmit = event => {
  event.preventDefault()
  const typed = address.value.trim()
  const href = !typed || /^[a-z]+:/i.test(typed) ? typed : typed.includes('@') ? `mailto:${typed}` : `https://${typed}`
  editor.view.focus() // Hides the form.
  const chain = editor.chain()
  if (!href) chain.unsetLink().run()
  else if (editor.state.selection.empty) chain.insertContent({ type: 'text', text: typed, marks: [{ type: 'link', attrs: { href } }] }).run()
  else chain.setLink({ href }).run()
}
form.onkeydown = event => { if (event.key === 'Escape') editor.view.focus() }
form.addEventListener('focusout', ({ relatedTarget }) => { if (!form.contains(relatedTarget)) form.hidden = true })
