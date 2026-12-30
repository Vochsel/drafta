// One undo history for everything: drafts, skills and the board. It lasts until the page is closed.
// A change is { undo, redo, key }. Changes with the same key soon after each other, such as typing, count as one.
const past = [], future = []
const MOST = 200, PAUSE = 1200
let last = 0, busy = false
let place = { get: () => null, go() {} }

// How to tell where the user is, and how to go back there, so that they see what an undo does.
export const setPlace = given => { place = given }

export function record(change) {
  if (busy) return
  const top = past.at(-1), now = Date.now()
  if (change.key && top?.key === change.key && now - top.time < PAUSE && !future.length) {
    top.redo = change.redo
    top.time = now
    return
  }
  past.push({ ...change, time: now, number: ++last, place: place.get() })
  if (past.length > MOST) past.shift()
  future.length = 0
}

function run(change, way) {
  busy = true
  try {
    place.go(change.place)
    change[way]()
  } finally { busy = false }
}

export const canUndo = () => past.length > 0
export const canRedo = () => future.length > 0
export function undo() {
  const change = past.pop()
  if (!change) return false
  future.push(change)
  run(change, 'undo')
  return true
}
export function redo() {
  const change = future.pop()
  if (!change) return false
  change.time = 0
  past.push(change)
  run(change, 'redo')
  return true
}

// Call it before making a change. The result undoes that change, even if others came after it.
export function undoNext() {
  const before = last
  if (past.length) past.at(-1).key = null // So that the change stays apart from it.
  return () => {
    const change = past.find(c => c.number > before)
    if (!change) return
    past.splice(past.indexOf(change), 1)
    run(change, 'undo')
  }
}
