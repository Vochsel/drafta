// Compares and merges text word by word.

const words = text => text.match(/\s+|\S+/g) ?? []
const TOO_LONG = 4e6

// The changes that turn one text into another: [{ start, end, text }], where words start..end of the first become text.
function changes(before, after) {
  const a = words(before), b = words(after)
  let head = 0, tail = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  while (tail < a.length - head && tail < b.length - head && a.at(-1 - tail) === b.at(-1 - tail)) tail++
  const n = a.length - tail, m = b.length - tail
  if (head === n && head === m) return []
  if ((n - head) * (m - head) > TOO_LONG) return [{ start: head, end: n, text: b.slice(head, m).join('') }]

  // Longest common subsequence.
  const common = Array.from({ length: n - head + 1 }, () => new Uint16Array(m - head + 1))
  const at = (i, j) => common[i - head][j - head]
  for (let i = n - 1; i >= head; i--)
    for (let j = m - 1; j >= head; j--)
      common[i - head][j - head] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1))

  const found = []
  let i = head, j = head
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { i++; j++; continue }
    const start = i, from = j
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) {
      if (j >= m || (i < n && at(i + 1, j) >= at(i, j + 1))) i++
      else j++
    }
    const text = b.slice(from, j).join('')
    const last = found.at(-1)
    const between = last && a.slice(last.end, start).join('')
    // Changed words with only a space between them are one change.
    if (last && /^[^\S\n]*$/.test(between)) Object.assign(last, { end: i, text: last.text + between + text })
    else found.push({ start, end: i, text })
  }
  return found
}

// [{ type: 'same' | 'del' | 'ins', text }]
export function diff(before, after) {
  const a = words(before), out = []
  const add = (type, text) => { if (text) out.push({ type, text }) }
  let done = 0
  for (const { start, end, text } of changes(before, after)) {
    add('same', a.slice(done, start).join(''))
    add('del', a.slice(start, end).join(''))
    add('ins', text)
    done = end
  }
  add('same', a.slice(done).join(''))
  return out
}

// True when less than half of the words are left, so there is little to carry changes into.
export function isRewrite(before, after) {
  const count = text => text.match(/\S+/g)?.length ?? 0
  const kept = diff(before, after).reduce((sum, { type, text }) => sum + (type === 'same' ? count(text) : 0), 0)
  return kept * 2 < count(before) || !count(before)
}

// Applies the changes made to base in theirs onto mine. Where both changed the same words, mine wins.
export function merge(base, theirs, mine) {
  if (theirs === base || isRewrite(base, mine)) return mine
  const own = changes(base, mine)
  const carried = changes(base, theirs).filter(t => !own.some(o =>
    (t.start < o.end && o.start < t.end) || (t.start === o.start && t.end === o.end && t.text === o.text)))
  const a = words(base)
  let out = '', done = 0
  for (const { start, end, text } of [...carried, ...own].sort((x, y) => x.start - y.start || x.end - y.end)) {
    out += a.slice(done, start).join('') + text
    done = end
  }
  return out + a.slice(done).join('')
}

export function newId() { return crypto.getRandomValues(new Uint32Array(1))[0].toString(36) }
