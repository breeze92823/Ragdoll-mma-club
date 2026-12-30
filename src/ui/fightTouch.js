import { BODY_KICK, CROSS, HEAD_KICK, JAB, LEG_KICK } from '../shared/moves.js'
import { strike, touch } from '../fight/controls.js'
import { TOUCH } from '../config.js'
import { el } from './dom.js'

// On-screen fight controls: joystick under the left thumb, strikes under the right. Hold BLOCK for
// a high guard, drag down while holding for the body.
const finger = (e) => e.pointerType !== 'mouse'
const capture = (node, id) => {
  try {
    node.setPointerCapture(id)
  } catch {
    // The pointer is already gone.
  }
}

export function createFightTouch(root) {
  const box = el('div', 'ft hidden')
  const zone = el('div', 'ft-zone')
  const base = el('div', 'ft-joy', '<i></i>')
  const knob = base.firstChild
  zone.append(base)
  const pad = el('div', 'ft-pad')

  let id = null
  let cx = 0
  let cy = 0
  const release = () => {
    id = null
    touch.x = touch.y = 0
    knob.style.transform = ''
    base.classList.remove('on')
    base.style.left = base.style.top = ''
  }
  zone.addEventListener('pointerdown', (e) => {
    if (!finger(e) || id !== null) return
    e.preventDefault()
    id = e.pointerId
    capture(zone, id)
    const r = zone.getBoundingClientRect()
    cx = e.clientX
    cy = e.clientY
    base.style.left = `${cx - r.left}px`
    base.style.top = `${cy - r.top}px`
    base.classList.add('on')
  })
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return
    const R = base.offsetWidth / 2
    let dx = e.clientX - cx
    let dy = e.clientY - cy
    const len = Math.hypot(dx, dy)
    if (len > R) {
      dx *= R / len
      dy *= R / len
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`
    const live = Math.min(1, len / R) < TOUCH.deadZone ? 0 : 1
    // Full speed from half a tilt: a fight needs quick feet, not fine steering.
    const k = live * Math.min(1, (len / R) * 2) / (len || 1)
    touch.x = (e.clientX - cx) * k
    touch.y = -(e.clientY - cy) * k
  })
  for (const t of ['pointerup', 'pointercancel']) zone.addEventListener(t, (e) => e.pointerId === id && release())

  const btn = (cls, label, code) => {
    const b = el('button', `ft-btn ${cls}`, label)
    b.type = 'button'
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      b.classList.add('on')
      strike(code)
    })
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('on'))
    return b
  }
  const block = el('button', 'ft-btn block', '<b>BLOCK</b><small>HEAD</small>')
  block.type = 'button'
  const word = block.lastChild
  let by = 0
  let held = null
  const setBlock = (z) => {
    touch.block = z
    block.classList.toggle('on', z > 0)
    block.classList.toggle('low', z === 2)
    word.textContent = z === 2 ? 'BODY' : 'HEAD'
  }
  block.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    held = e.pointerId
    capture(block, held)
    by = e.clientY
    setBlock(1)
  })
  block.addEventListener('pointermove', (e) => e.pointerId === held && setBlock(e.clientY - by > 22 ? 2 : 1))
  for (const t of ['pointerup', 'pointercancel']) block.addEventListener(t, () => ((held = null), setBlock(0)))

  pad.append(btn('hk', 'HEAD<br>KICK', HEAD_KICK), btn('bk', 'BODY<br>KICK', BODY_KICK), btn('lk', 'LEG<br>KICK', LEG_KICK), block, btn('jab', 'JAB', JAB), btn('cross', 'CROSS', CROSS))
  box.append(zone, pad)
  root.append(box)
  return {
    show(on) {
      box.classList.toggle('hidden', !on)
      if (!on) {
        release()
        setBlock(0)
      }
    },
  }
}
