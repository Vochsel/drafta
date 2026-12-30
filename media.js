// Images and videos: reading what the user picks, showing and playing it, and taking it out again.
import { addFile, fileOf, download, zip } from './files.js'
import { content, about, variations, FIELDS, MAIN } from './store.js'
import { el, icon, toast } from './dom.js'
import { play as sound } from './juice.js'

const KEEP = 4e6 // Images up to this many bytes stay as they are.
const isVideoFile = file => file.type.startsWith('video/')
export const mediaIn = transfer => [...transfer.files].filter(file => /^(image|video)\//.test(file.type))

// 'image' or 'video', or null when there is none.
export const kindOf = id => {
  const file = fileOf(id)
  return file && (isVideoFile(file.blob) ? 'video' : 'image')
}

export async function shrink(file, size) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, size / Math.min(bitmap.width, bitmap.height))
  const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas
}

function videoSize(file) {
  const url = URL.createObjectURL(file), video = el('video', { preload: 'metadata', muted: true, src: url })
  return new Promise((resolve, reject) => {
    video.onloadedmetadata = () => video.videoWidth ? resolve({ width: video.videoWidth, height: video.videoHeight }) : reject(new Error('unplayable'))
    video.onerror = () => reject(new Error('unplayable'))
  }).finally(() => { video.src = ''; URL.revokeObjectURL(url) })
}

// Stores a picked file and gives { id, width, height }, or says what is wrong and gives null.
export async function takeMedia(file) {
  const video = isVideoFile(file)
  try {
    if (file.size > 3e7) toast('Adding the file…')
    if (video) {
      const size = await videoSize(file)
      return { id: await addFile(file, file.name, size), ...size }
    }
    const { width, height } = await createImageBitmap(file)
    const asIs = file.type === 'image/gif' || file.size <= KEEP && /png|jpeg|webp/.test(file.type)
    const smaller = !asIs && await shrink(file, 1600)
    const blob = asIs ? file : await new Promise(resolve => smaller.toBlob(resolve, 'image/jpeg', .88))
    return { id: await addFile(blob, asIs ? file.name : file.name?.replace(/\.\w+$/, '.jpg'), { width, height }), width, height }
  } catch (error) {
    toast(error?.name === 'QuotaExceededError' ? 'Not saved: this device has no room for that file.'
      : error?.message === 'unplayable' ? 'This browser can’t play that video. An MP4 should work.'
        : error?.message === 'No storage' ? 'This browser does not let Drafta keep files. A private window can cause that.'
          : video ? 'That video could not be saved' : 'That file could not be read as an image')
    return null
  }
}

// ---- Showing

// Fills a .media with an image or video. hint is what an empty one says.
export function drawMedia(media, id, hint) {
  const file = fileOf(id), video = kindOf(id) === 'video'
  media.classList.toggle('empty', !file)
  media.classList.toggle('video', video)
  if (!file) { media.replaceChildren(hint); return delete media.dataset.file }
  if (media.dataset.file === id) return
  media.dataset.file = id
  // Knowing its shape keeps the page from jumping once it has loaded.
  const shape = node => { if (file.width) node.style.aspectRatio = file.width / file.height; return node }
  if (!video) return media.replaceChildren(shape(el('img', { src: file.url, alt: '', draggable: false })))
  // The time makes Safari show the first frame.
  const node = el('video', { src: file.url + '#t=0.001', loop: true, playsInline: true, preload: 'metadata' })
  const time = el('small')
  const clock = () => {
    const left = Math.round((node.duration || 0) - (node.paused ? 0 : node.currentTime))
    time.textContent = Number.isFinite(left) ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''
  }
  node.onloadedmetadata = node.ontimeupdate = clock
  node.onplay = node.onpause = () => { media.classList.toggle('playing', !node.paused); clock(); dispatchEvent(new Event('drafta-play')) }
  media.replaceChildren(shape(node), el('span', { className: 'play' }, icon('i-play')), time)
}

let playing = null
export const isPlaying = media => media.querySelector('video')?.paused === false
export function togglePlay(media) {
  const video = media.querySelector('video')
  if (!video.paused) return video.pause()
  if (playing !== video) playing?.pause()
  playing = video
  video.play().catch(() => {})
}
// A video stops when it is no longer on screen, such as after going to another draft.
export function stopHidden() {
  if (playing && !(playing.isConnected && playing.checkVisibility())) { playing.pause(); playing = null }
}

// ---- Taking it out

const ENDINGS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
const safe = name => name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim()
const nameFor = (id, base) => {
  const { blob, name } = fileOf(id)
  return (safe(name.replace(/\.\w+$/, '')) || safe(base) || kindOf(id)) + ending(blob, name)
}
const ending = (blob, name) => '.' + (ENDINGS[blob.type] ?? name.match(/\.(\w+)$/)?.[1] ?? 'bin')

export function downloadMedia(id, base = '') {
  sound('save')
  download(fileOf(id).blob, nameFor(id, base))
}

// Browsers only take PNG images. A few may take more, so they are asked.
const canCopy = type => !!window.ClipboardItem && (type.startsWith('image/') || !!ClipboardItem.supports?.(type))
async function copyMedia(id) {
  const { blob } = fileOf(id)
  const direct = !blob.type.startsWith('image/') || blob.type === 'image/png'
  const png = async () => {
    const bitmap = await createImageBitmap(blob), canvas = el('canvas', { width: bitmap.width, height: bitmap.height })
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  }
  try {
    // Safari wants the item made right away, with the image to follow.
    await navigator.clipboard.write([new ClipboardItem({ [direct ? blob.type : 'image/png']: direct ? blob : png() })])
    sound('copy')
    toast(kindOf(id) === 'video' ? 'Video copied' : 'Image copied')
  } catch { toast('The browser blocked copying') }
}

// Menu items for an image or video.
export const mediaActions = (id, base) => {
  const kind = kindOf(id)
  if (!kind) return []
  return [
    { label: `Download ${kind}`, icon: 'i-download', run: () => downloadMedia(id, base) },
    ...canCopy(fileOf(id).blob.type) ? [{ label: `Copy ${kind}`, icon: 'i-copy', run: () => copyMedia(id) }] : [],
  ]
}

const asText = (shown, platform) => [
  about(platform).to && shown.to && `To: ${shown.to}`,
  shown.title && about(platform).title && `${about(platform).title === 'subject' ? 'Subject' : 'Title'}: ${shown.title}`,
  shown.text,
].filter(Boolean).join('\n\n') + '\n'

export function downloadText(shown, name) {
  sound('save')
  download(new Blob([asText(shown, shown.platform)], { type: 'text/plain' }), `${safe(name) || 'Draft'}.txt`)
}

// A zip with the draft's text, each platform's own version of it, and every image and video in use.
export async function downloadAll(draft, name) {
  const folder = safe(name) || 'Draft', main = content(draft), files = new Map(), media = new Set()
  const add = (path, what) => {
    const [, base, end] = path.match(/^(.*?)(\.\w+)?$/)
    let free = path
    for (let n = 2; files.has(free.toLowerCase()); n++) free = `${base} ${n}${end ?? ''}`
    files.set(free.toLowerCase(), [`${folder}/${free}`, what])
  }
  for (const platform of [MAIN, ...variations(draft)]) {
    const shown = content(draft, platform)
    const own = platform === MAIN || FIELDS.some(field => field !== 'image' && shown[field] !== main[field])
    if (own && (shown.text || shown.title)) add(`${about(platform).label}.txt`, asText(shown, platform))
    if (!about(platform).image || !kindOf(shown.image) || media.has(shown.image)) continue
    media.add(shown.image)
    const file = nameFor(shown.image, kindOf(shown.image))
    add(platform === MAIN ? file : `${about(platform).label} ${file}`, fileOf(shown.image).blob)
  }
  if (!files.size) return toast('This draft is empty')
  if (media.size) toast('Making the zip…')
  try {
    download(await zip([...files.values()]), `${folder}.zip`)
    sound('save')
    toast('Downloaded')
  } catch (error) { toast(error instanceof RangeError ? 'Too big for one zip. Download the videos one by one.' : 'The zip could not be made') }
}
