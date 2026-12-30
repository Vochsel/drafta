// Drafts that go out one after another, such as an email and its follow-ups.
// Those in a sequence share a series, and step puts them in order. Steps may have gaps.
import { newId } from './text.js'

// Every draft of the sequence this one is in, in order. A draft that is in none is alone in the list.
export const sequence = (drafts, draft) =>
  draft.series ? drafts.filter(d => d.series === draft.series).sort((a, b) => a.step - b.step) : [draft]

export const previous = (drafts, draft) => {
  const steps = sequence(drafts, draft)
  return steps[steps.indexOf(draft) - 1]
}

function arrange(steps) {
  const series = steps.find(d => d.series)?.series ?? newId()
  steps.forEach((draft, step) => Object.assign(draft, { series, step }))
}

// Puts a draft at a place in the sequence of another, which may be the one it is already in. Without a place it goes last.
export function join(drafts, draft, other, place = Infinity) {
  if (draft === other) return
  const steps = sequence(drafts, other).filter(d => d !== draft)
  leave(draft)
  steps.splice(place, 0, draft)
  // A new sequence keeps nothing of the one the draft was in.
  arrange(steps)
  draft.folder = other.folder
  draft.rank = other.rank
}

export function leave(draft) {
  delete draft.series
  delete draft.step
}

// The drafts in the order given, but with each sequence together, where the first of it comes.
export function together(drafts) {
  const done = new Set()
  return drafts.flatMap(draft => {
    if (!draft.series) return [draft]
    if (done.has(draft.series)) return []
    done.add(draft.series)
    return sequence(drafts, draft)
  })
}

const DAY = 864e5
const day = when => Date.parse(when.slice(0, 10)) // As UTC, where every day is as long.
export const daysBetween = (a, b) => Math.round((day(b) - day(a)) / DAY)

// When a follow-up could go out: as long after the last one as that came after the one before it, or else three days.
export function nextDate(drafts, draft) {
  if (!draft.date) return
  const before = previous(drafts, draft)?.date
  const gap = before ? daysBetween(before, draft.date) : 0
  return new Date(day(draft.date) + (gap > 0 ? gap : 3) * DAY).toISOString().slice(0, 10) + draft.date.slice(10)
}
