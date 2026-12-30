import { onReservedAreas } from '../bloxity.js'

// Turns Bloxity's own screen areas (toolbar, chat) and the window size into CSS variables and body
// classes. Nothing about those areas is hard-coded: the numbers always come from the SDK wrapper.
//   --top      lowest reserved edge above the middle of the screen (centred text starts here)
//   --top-all  lowest reserved edge anywhere (full-width things start here)
//   --chat-r   right edge of the chat under the toolbar
//   --left-top same, for things on the left third
const listeners = new Set()
export const layout = { portrait: false, compact: false, top: 0, topAll: 0, w: 0, h: 0 }
let areas = []

function apply() {
  const w = window.innerWidth
  const h = window.innerHeight
  const bottomOver = (x0, x1) => areas.reduce((m, a) => (a.width && a.height && a.left < x1 && a.left + a.width > x0 && a.top < h * 0.6 ? Math.max(m, a.top + a.height) : m), 0)
  layout.w = w
  layout.h = h
  layout.portrait = w / h < 0.9
  layout.compact = !layout.portrait && h < 520
  layout.top = bottomOver(w * 0.36, w * 0.64)
  layout.topAll = bottomOver(0, w)
  // Dialogs sit beside Bloxity's corner when there is room for them, otherwise below it.
  const right = areas.reduce((m, a) => (a.width && a.height && a.left < w / 2 ? Math.max(m, a.left + a.width) : m), 0)
  const beside = w - right >= 440 && !layout.portrait
  const s = document.documentElement.style
  // Right edge of what sits under the toolbar on the left (chat).
  s.setProperty('--chat-r', `${Math.round(areas.reduce((m, a) => (a.width && a.height && a.top > 20 && a.left < w * 0.3 ? Math.max(m, a.left + a.width) : m), 0))}px`)
  s.setProperty('--dlg-l', `${beside ? Math.round(right) + 8 : 8}px`)
  s.setProperty('--dlg-t', `${beside ? 8 : Math.round(layout.topAll) + 6}px`)
  s.setProperty('--top', `${Math.round(layout.top)}px`)
  s.setProperty('--top-all', `${Math.round(layout.topAll)}px`)
  s.setProperty('--left-top', `${Math.round(bottomOver(0, w * 0.33))}px`)
  document.body.classList.toggle('portrait', layout.portrait)
  document.body.classList.toggle('compact', layout.compact)
  for (const fn of listeners) fn(layout)
}
export function installLayout() {
  onReservedAreas((next) => {
    areas = next
    apply()
  })
  window.addEventListener('resize', apply)
  window.visualViewport?.addEventListener('resize', apply)
}
export function onLayout(fn) {
  listeners.add(fn)
  fn(layout)
  return () => listeners.delete(fn)
}
