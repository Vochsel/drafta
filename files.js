// Images, videos and other files, in this browser's IndexedDB, which has far more room than localStorage.
// Drafts, versions, skills and the board refer to a file by id and can share it.
import { newId } from './text.js'

const OLD = 'drafta-image-' // Files were once data URLs in localStorage, under this and their id.
const known = new Map() // By id: { blob, name, width, height, url }, or null while it is being looked up or when there is none.
let db

const done = request => new Promise((resolve, reject) => {
  request.onsuccess = request.oncomplete = () => resolve(request.result)
  request.onerror = request.onabort = () => reject(request.error)
})
const table = mode => db.transaction('files', mode).objectStore('files')

// used gives the ids that anything refers to. The rest is deleted, unless Drafta is open elsewhere, where it may still be undone.
export async function openFiles(used) {
  try {
    const opening = indexedDB.open('drafta', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('files')
    db = await done(opening)
    const locks = navigator.locks
    await locks?.request('drafta', { ifAvailable: true }, async only => {
      if (!only) return
      const ids = used(), store = table('readwrite')
      for (const id of await done(store.getAllKeys())) if (!ids.has(id)) store.delete(id)
    })
    locks?.request('drafta', { mode: 'shared' }, () => new Promise(() => {}))
    const store = table('readonly')
    const [ids, files] = await Promise.all([done(store.getAllKeys()), done(store.getAll())])
    ids.forEach((id, i) => remember(id, files[i]))
  } catch (error) { console.warn('Files can only be kept until this page is closed.', error) }
  await moveOld(used)
}

// The old copies only go once the new ones are safely stored.
async function moveOld(used) {
  const old = Object.keys(localStorage).filter(key => key.startsWith(OLD))
  if (!old.length) return
  const ids = used(), files = []
  for (const key of old) {
    const id = key.slice(OLD.length)
    if (ids.has(id)) files.push([id, { blob: await (await fetch(localStorage.getItem(key))).blob(), name: '' }])
  }
  for (const [id, file] of files) remember(id, file)
  if (!db) return
  const store = table('readwrite')
  for (const [id, file] of files) store.put(file, id)
  try { await done(store.transaction) } catch { return }
  for (const key of old) localStorage.removeItem(key)
}

function remember(id, file) {
  known.set(id, { ...file, url: URL.createObjectURL(file.blob) })
}

// { blob, name, url }. Something added in another tab is fetched first, and the page is drawn again once it is there.
export function fileOf(id) {
  if (!id) return null
  if (!known.has(id) && db) {
    known.set(id, null)
    done(table('readonly').get(id)).then(file => {
      if (!file) return known.delete(id)
      remember(id, file)
      dispatchEvent(new Event('drafta-change'))
    }).catch(() => {})
  }
  return known.get(id) ?? null
}

// size is { width, height }, for an image or video.
export async function addFile(blob, name = blob.name ?? '', size = {}) {
  if (!db) throw new DOMException('No storage', 'InvalidStateError')
  // Asks the browser not to clear this site when it runs low on space.
  navigator.storage?.persist?.().catch(() => {})
  const id = newId(), store = table('readwrite')
  store.put({ blob, name, ...size }, id)
  await done(store.transaction)
  remember(id, { blob, name, ...size })
  return id
}

export async function dataUrl(blob) {
  const reader = new FileReader()
  reader.readAsDataURL(blob)
  await new Promise((resolve, reject) => { reader.onload = resolve; reader.onerror = reject })
  return reader.result
}

export function download(blob, name) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

// ---- Zip files

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n >>> 1 ^ (n & 1 && 0xedb88320)
  return n
})
async function crc32(blob) {
  let crc = ~0
  // In pieces, as a video may not fit in memory.
  for (let at = 0; at < blob.size; at += 8e6)
    for (const byte of new Uint8Array(await blob.slice(at, at + 8e6).arrayBuffer())) crc = crc >>> 8 ^ CRC[(crc ^ byte) & 255]
  return ~crc >>> 0
}

// files: [[path, a Blob or text]]. Stored without compressing them, which every zip tool can read.
export async function zip(files) {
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
  for (const [path, content] of files) {
    const blob = content instanceof Blob ? content : new Blob([content])
    const name = new TextEncoder().encode(path)
    // version, UTF-8 names, no compression, time, date, checksum, both sizes, name length, no extra field
    const about = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, await crc32(blob)], [4, blob.size], [4, blob.size], [2, name.length], [2, 0]]
    const head = numbers([[4, 0x04034b50], ...about])
    const entry = numbers([[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]])
    body.push(head, name, blob)
    index.push(entry, name)
    offset += head.length + name.length + blob.size
    indexSize += entry.length + name.length
  }
  // The format's plain version counts to 4 GB.
  if (offset + indexSize >= 2 ** 32) throw new RangeError('Too big')
  const end = numbers([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, offset], [2, 0]])
  return new Blob([...body, ...index, end], { type: 'application/zip' })
}
