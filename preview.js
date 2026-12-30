// Draws the previews in platforms.css.
import { PLATFORMS } from './store.js'
import { $, el, fill } from './dom.js'
import { drawMedia } from './media.js'
import { postDate } from './dates.js'

export const PROFILE = ['name', 'handle', 'headline']
const pickProfile = profile => Object.fromEntries(PROFILE.map(field => [field, profile[field]]))

export function renderAvatars(parent, profile) {
  for (const avatar of parent.querySelectorAll('.avatar')) {
    avatar.style.backgroundImage = profile.avatar ? `url(${profile.avatar})` : ''
    avatar.textContent = profile.avatar ? '' : (profile.name || profile.handle || '').trim().slice(0, 1).toUpperCase()
  }
}

// Draws a draft as it looks on its platform. The post is the one being edited, or a card on the board.
export function drawPost(post, shown, profile, hint = 'Add image or video') {
  const { title } = PLATFORMS[shown.platform]
  if (post.dataset.platform !== shown.platform) {
    post.dataset.platform = shown.platform
    post.classList.remove(...Object.keys(PLATFORMS))
    post.classList.add(shown.platform)
    post.replaceChildren($('#t-' + shown.platform).content.cloneNode(true))
  }

  fill(post, { ...shown, ...pickProfile(profile) })
  for (const grow of post.querySelectorAll('.grow')) {
    const { value, dataset } = grow.querySelector('textarea')
    grow.querySelector('.mirror').replaceChildren(...(dataset.field === 'text' && !title ? highlight(value) : [value]), '\u200b')
  }
  for (const user of post.querySelectorAll('.user')) {
    user.textContent = profile.handle || 'handle'
    post.style.setProperty('--user', user.offsetWidth + 5 + 'px')
  }
  // What it would say once it is posted. Without a date that is just now.
  for (const time of post.querySelectorAll('time')) {
    time.dataset.now ??= time.textContent
    time.textContent = shown.date ? postDate[time.dataset.style](shown.date) : time.dataset.now
  }
  renderAvatars(post, profile)
  for (const media of post.querySelectorAll('.media')) drawMedia(media, shown.image, hint)
}

const highlight = text => text.split(/(https?:\/\/\S+|(?<![\p{L}\p{N}_&/])[#@][\p{L}\p{N}_]+)/u)
  .map((part, i) => i % 2 ? el('b', {}, part) : part)
