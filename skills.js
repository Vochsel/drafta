// The user's own skills, such as a tone of voice. Each one is a folder in the Agent Skills format: agentskills.io/specification
// skill: {
//   id, updated, title, description, body,
//   license, compatibility, tools, metadata,      optional front matter. metadata is lines of "key: value"
//   links: [{ id, title, url }],
//   files: [{ id, path, note, text } or { id, path, note, data }],      data is the id of a stored data URL
// }

import { load, update, newId } from './store.js'
import { fileOf, zip } from './files.js'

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

// The skill's folder as a zip file.
export function zipSkill(skill) {
  const name = nameOf(skill)
  return zip([
    [`${name}/SKILL.md`, skillFile(skill)],
    ...skill.files.map(file => [`${name}/${file.path}`, file.data ? fileOf(file.data)?.blob ?? '' : file.text]),
  ])
}
