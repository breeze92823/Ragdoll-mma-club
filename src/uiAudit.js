// Development only: finds layout faults on the current screen. __game.audit() -> list of texts.
import { onReservedAreas } from './bloxity.js'

let areas = []
onReservedAreas((a) => (areas = a))
export function audit(min = 44) {
  const out = []
  const w = innerWidth
  const h = innerHeight
  const name = (e) => `${e.className.replace(/btn|plate/g, '').trim()}"${e.innerText.trim().replace(/\s+/g, ' ').slice(0, 22)}"`
  const seen = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
  // Only what can be reached: not covered by a window, not scrolled away.
  const list = [...document.querySelectorAll('#ui button')].filter(seen).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ e, r }) => {
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    const box = e.closest('.panel, .people, .daily-box')?.getBoundingClientRect()
    if (box && (r.bottom > box.bottom || r.top < box.top)) return false
    if (r.right > w + 1 || r.left < -1 || r.bottom > h + 1 || r.top < -1) out.push(`off screen: ${name(e)}`)
    else if (at && !e.contains(at) && !at.closest('.panel, .daily, .banner')) out.push(`covered: ${name(e)} by ${at.className}`)
    return at && e.contains(at)
  })
  for (const { e, r } of list) {
    if (r.width < min - 0.5 || r.height < min - 0.5) out.push(`small: ${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    for (const a of areas) if (a.width && r.left < a.left + a.width - 1 && r.right > a.left + 1 && r.top < a.top + a.height - 1 && r.bottom > a.top + 1 && !e.closest('.compact .daily')) out.push(`in Bloxity's ${a.id}: ${name(e)}`)
    for (const t of e.querySelectorAll('b, small, em')) {
      const q = t.getBoundingClientRect()
      if (q.width && t.innerText && (q.right > r.right + 2 || q.left < r.left - 2)) out.push(`text sticks out: ${name(e)}`)
      if (q.width && t.innerText && parseFloat(getComputedStyle(t).fontSize) < 9) out.push(`tiny text: ${name(e)} ${getComputedStyle(t).fontSize}`)
    }
  }
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
    const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
    const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
    if (x > 6 && y > 4) out.push(`overlap: ${name(a.e)} / ${name(b.e)}`)
  }))
  if (document.scrollingElement.scrollWidth > w) out.push('page scrolls sideways')
  return [...new Set(out)]
}
