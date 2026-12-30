// The user's own skills, such as a tone of voice. Each one is a folder in the Agent Skills format: agentskills.io/specification
// skill: {
//   id, updated, title, description, body,
//   license, compatibility, tools, metadata,      optional front matter. metadata is lines of "key: value"
//   links: [{ id, title, url }],
//   files: [{ id, path, note, text } or { id, path, note, data }],      data is the id of a stored data URL
// }

import { load, update, newId, getBlob } from './store.js'

export const LIMITS = { name: 64, description: 1024, compatibility: 500 }

// The format allows lowercase letters, numbers and single hyphens in a name.
export const nameOf = ({ title }) => title.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, LIMITS.name).replace(/-$/, '')

const line = text => (text ?? '').replace(/\s+/g, ' ').trim()

// What keeps a skill from being valid, in words for the user.
export function problems(skill) {
  const long = (label, field) => line(skill[field]).length > LIMITS[field] && `Shorten ${label} to ${LIMITS[field]} characters.`
  return [
    !nameOf(skill) && (skill.title.trim() ? 'The name needs a letter from a to z, or a number.' : 'Give it a name.'),
    !line(skill.description) && 'Say when to use it.',
    long('when to use it', 'description'),
    long('compatibility', 'compatibility'),
    skill.links.some(link => link.url.trim() && !address(link.url)) && 'One of the links is not a web address.',
  ].filter(Boolean)
}

export function address(url) {
  try {
    const { href, protocol } = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? url.trim() : 'https://' + url.trim())
    return /^(https?|mailto):$/.test(protocol) ? href.replaceAll('(', '%28').replaceAll(')', '%29') : null
  } catch { return null }
}

const FOLDERS = [[/\.(sh|py|js|mjs|ts|rb|pl|ps1)$/i, 'scripts'], [/\.(md|txt|csv|json|html?|ya?ml)$/i, 'references'], [/./, 'assets']]

// A tidy relative path that no other file of the skill has. Files without a folder go in the usual one for their kind.
export function filePath(skill, path, id) {
  let parts = path.split(/[\\/]+/).map(p => p.trim().replace(/[^\p{L}\p{N}._-]+/gu, '-')).filter(p => p && !/^\.+$/.test(p))
  if (!parts.length) parts = ['notes.md']
  if (parts.length === 1) parts.unshift(FOLDERS.find(([kind]) => kind.test(parts[0]))[1])
  const [, stem, end] = parts.join('/').match(/^(.*?)(\.[^./]*)?$/)
  const taken = new Set(skill.files.filter(f => f.id !== id).map(f => f.path.toLowerCase()))
  let result = stem + (end ?? '')
  for (let n = 2; taken.has(result.toLowerCase()); n++) result = `${stem}-${n}${end ?? ''}`
  return result
}

// JSON strings are valid YAML.
const yaml = text => JSON.stringify(text)

export function skillFile(skill) {
  const name = nameOf(skill)
  const extra = (skill.metadata ?? '').split('\n').map(entry => entry.match(/^\s*([^:]+?)\s*:\s*(.*?)\s*$/)).filter(Boolean)
  const front = [
    `name: ${/^(true|false|null|yes|no|on|off|y|n|[\de-]+)$/.test(name) ? yaml(name) : name}`,
    `description: ${yaml(line(skill.description))}`,
    ...[['license', 'license'], ['compatibility', 'compatibility'], ['allowed-tools', 'tools']]
      .filter(([, field]) => line(skill[field])).map(([key, field]) => `${key}: ${yaml(line(skill[field]))}`),
    ...extra.length ? ['metadata:', ...new Map(extra.map(([, key, value]) => [key, `  ${/^[\w-]+$/.test(key) && !/^\d/.test(key) ? key : yaml(key)}: ${yaml(value)}`])).values()] : [],
  ]
  // An AI only opens files it knows about, so the text lists them.
  const links = skill.links.map(({ title, url }) => ({ title: line(title), href: address(url) })).filter(l => l.href)
    .map(({ title, href }) => `- [${(title || href).replace(/[[\]]/g, '\\$&')}](${href})`)
  const files = skill.files.map(({ path, note }) => `- [${path}](${encodeURI(path)})${line(note) ? `: ${line(note)}` : ''}`)
  return [
    `---\n${front.join('\n')}\n---`,
    skill.body.trim(),
    links.length && `## Links\n\n${links.join('\n')}`,
    files.length && `## Files\n\n${files.join('\n')}`,
  ].filter(Boolean).join('\n\n') + '\n'
}

export function createSkill({ title = '', description = '', body = '', files = [] } = {}) {
  return update(data => {
    const skill = { id: newId(), updated: Date.now(), title, description, body, links: [], files: [] }
    for (const { path, text, note = '' } of files) skill.files.push({ id: newId(), path: filePath(skill, path), text, note })
    data.skills.push(skill)
    return skill
  })
}

export const findSkill = id => load().skills.find(s => s.id === id)

const bytesOf = file => file.data
  ? Uint8Array.from(atob(getBlob(file.data)?.split(',')[1] ?? ''), c => c.charCodeAt(0))
  : new TextEncoder().encode(file.text)

// The skill's folder as a zip file.
export function zipSkill(skill) {
  const name = nameOf(skill)
  return zip([
    [`${name}/SKILL.md`, new TextEncoder().encode(skillFile(skill))],
    ...skill.files.map(file => [`${name}/${file.path}`, bytesOf(file)]),
  ])
}

function crc32(bytes) {
  let crc = ~0
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 && 0xedb88320)
  }
  return ~crc >>> 0
}

// Stores the files without compressing them, which every zip tool can read.
function zip(files) {
  const numbers = list => {
    const view = new DataView(new ArrayBuffer(list.reduce((sum, [size]) => sum + size, 0)))
    let at = 0
    for (const [size, value] of list) { size === 2 ? view.setUint16(at, value, true) : view.setUint32(at, value, true); at += size }
    return new Uint8Array(view.buffer)
  }
  const now = new Date()
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1
  const day = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate()
  const body = [], index = []
  let offset = 0, indexSize = 0
  for (const [path, bytes] of files) {
    const name = new TextEncoder().encode(path)
    // version, UTF-8 names, no compression, time, date, checksum, both sizes, name length, no extra field
    const about = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, name.length], [2, 0]]
    const head = numbers([[4, 0x04034b50], ...about])
    const entry = numbers([[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]])
    body.push(head, name, bytes)
    index.push(entry, name)
    offset += head.length + name.length + bytes.length
    indexSize += entry.length + name.length
  }
  const end = numbers([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, offset], [2, 0]])
  return new Blob([...body, ...index, end], { type: 'application/zip' })
}
