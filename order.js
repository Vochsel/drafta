// The order of the sidebar, which is the user's own. New drafts go on top, and nothing moves by itself.
// Each draft has a rank, lowest first. A sequence shares one, as it stays together. Folders are in data.order, by name.
import { sequence, together } from './sequence.js'

export const ordered = drafts => together(drafts.toSorted((a, b) => a.rank - b.rank))

// Drafts from before there was an order go in as they were shown then, last changed first.
export function rankNew(drafts) {
  const without = drafts.filter(d => d.rank == null).sort((a, b) => b.updated - a.updated)
  if (!without.length) return
  const top = topRank(drafts) - without.length
  without.forEach((draft, i) => { draft.rank = top + 1 + i })
  for (const draft of without) if (draft.series) draft.rank = Math.min(...sequence(drafts, draft).map(d => d.rank))
}
export const topRank = drafts => Math.min(0, ...drafts.filter(d => d.rank != null).map(d => d.rank)) - 1

// What is in a folder, or in none, as a list of sequences. Most have a single draft. Posted drafts are in no place.
const groupsIn = (drafts, folder) => {
  const groups = new Map()
  for (const draft of ordered(drafts)) {
    if (draft.posted || (draft.folder ?? '') !== (folder ?? '')) continue
    const key = draft.series ?? draft.id
    groups.set(key, [...groups.get(key) ?? [], draft])
  }
  return [...groups.values()]
}

// Puts a draft, with its sequence, into a folder or none: before another draft, or last.
export function put(drafts, draft, folder, next) {
  const moving = sequence(drafts, draft)
  const groups = groupsIn(drafts, folder).filter(group => !group.includes(draft))
  const at = next ? groups.findIndex(group => group.includes(next)) : groups.length
  const low = groups[at - 1]?.[0].rank ?? (groups[at]?.[0].rank ?? draft.rank + 1) - 2
  const high = groups[at]?.[0].rank ?? low + 2
  const rank = (low + high) / 2
  if (rank <= low || rank >= high) {
    // No room left between them.
    let i = 0, last
    for (const other of ordered(drafts)) {
      if (!other.series || other.series !== last) i++
      last = other.series
      other.rank = i
    }
    return put(drafts, draft, folder, next)
  }
  for (const one of moving) Object.assign(one, { rank, folder: folder || undefined })
}

// The draft that a draft would go before to move one place up or down, null for last, or undefined when it can't.
export function beside(drafts, draft, by) {
  if (draft.posted) return
  const groups = groupsIn(drafts, draft.folder), to = groups.findIndex(group => group.includes(draft)) + by
  if (to < 0 || to >= groups.length) return
  return groups[by > 0 ? to + 1 : to]?.[0] ?? null
}
// The draft after this one's sequence, where it is now.
export const after = (drafts, draft) => {
  const groups = groupsIn(drafts, draft.folder)
  return groups[groups.findIndex(group => group.includes(draft)) + 1]?.[0] ?? null
}
export const first = (drafts, folder) => groupsIn(drafts, folder)[0]?.[0] ?? null
