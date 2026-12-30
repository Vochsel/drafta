// The main text of a draft is plain, because that is what the platforms take.
// Formatting is kept beside it as draft.rich, a Tiptap document whose plain text is draft.text.

const inline = (content = []) => {
  let out = ''
  content.forEach((node, i) => {
    if (node.type === 'hardBreak') { out += '\n'; return }
    out += node.text ?? ''
    // The address of a link is added after its last piece, unless the text already is the address.
    const href = linkOf(node)
    if (!href || linkOf(content[i + 1]) === href) return
    let words = '', j = i
    while (j >= 0 && linkOf(content[j]) === href) words = (content[j--].text ?? '') + words
    if (!sameLink(words, href)) out += ` (${href.replace(/^mailto:/, '')})`
  })
  return out
}
const linkOf = node => node?.marks?.find(mark => mark.type === 'link')?.attrs.href
const bare = link => link.trim().replace(/^(https?:\/\/|mailto:)/, '').replace(/\/$/, '')
const sameLink = (a, b) => bare(a) === bare(b)

function lines(node) {
  const children = node.content ?? []
  switch (node.type) {
    case 'bulletList': return children.flatMap(item => bullet('• ', item))
    case 'orderedList': return children.flatMap((item, i) => bullet(`${(node.attrs?.start ?? 1) + i}. `, item))
    case 'doc': case 'blockquote': return children.flatMap(lines)
    default: return inline(children).split('\n')
  }
}
const bullet = (mark, item) => (item.content ?? []).flatMap(lines).map((line, i) => (i ? '   ' : mark) + line)

export const toPlain = doc => lines(doc).join('\n')

const paragraph = text => text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }

// One paragraph a line. Lines that look like a list become one, as long as the text stays the same.
export function fromPlain(text) {
  const content = []
  for (const line of text.split(/\r\n?|\n/)) {
    const last = content.at(-1)
    const [, dot, number, rest] = line.match(/^(?:(• )|(\d{1,3})\. )(\S.*)$/) ?? []
    const item = rest && { type: 'listItem', content: [paragraph(rest)] }
    if (dot && last?.type === 'bulletList') last.content.push(item)
    else if (dot) content.push({ type: 'bulletList', content: [item] })
    else if (number && last?.type === 'orderedList' && last.attrs.start + last.content.length === +number) last.content.push(item)
    else if (number) content.push({ type: 'orderedList', attrs: { start: +number }, content: [item] })
    else content.push(paragraph(line))
  }
  return { type: 'doc', content }
}

export const docOf = ({ rich, text }) => rich && toPlain(rich) === text ? rich : fromPlain(text)
