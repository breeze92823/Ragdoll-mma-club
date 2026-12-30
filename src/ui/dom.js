import { play } from '../audio.js'

// Tiny DOM helpers. Every game button goes through `button`, so hover, press and release always
// move and sound the same.
export function el(tag, cls = '', html = '') {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== '') e.innerHTML = html
  return e
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const money = (n) => `$${Math.floor(n).toLocaleString('en-US')}`

export function button(label, cls, fn, { sound = 'press', hover } = {}) {
  const b = el('button', `btn ${cls}`, `<span>${label}</span>`)
  b.type = 'button'
  b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && !b.disabled && play('hover', hover))
  b.addEventListener('pointerdown', () => {
    if (b.disabled) return
    b.classList.add('down')
    play(sound)
  })
  for (const e of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(e, () => b.classList.remove('down'))
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    if (b.disabled) return
    play('release')
    fn?.(b)
  })
  return b
}

// Counts a number up in the element. Returns a function that finishes it at once.
export function countUp(node, to, { from = 0, time = 900, format = (v) => Math.round(v).toLocaleString('en-US'), sound = 'tick' } = {}) {
  const t0 = performance.now()
  let done = false
  let last = 0
  const end = () => {
    done = true
    node.textContent = format(to)
  }
  const frame = (now) => {
    if (done || !node.isConnected) return
    const u = Math.min(1, (now - t0) / time)
    node.textContent = format(from + (to - from) * (1 - (1 - u) ** 3))
    if (sound && now - last > 70 && u < 1 && to !== from) {
      last = now
      play(sound, { rate: 0.9 + u * 0.5 })
    }
    if (u >= 1) return end()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  return end
}
