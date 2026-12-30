import { BODY_KICK, CROSS, DODGE, HEAD_KICK, LEG_KICK, RAGE } from '../shared/moves.js'
import { letGo, punch, strike, touch } from '../fight/controls.js'
import { TOUCH } from '../config.js'
import { el } from './dom.js'

// On-screen fight controls: joystick under the left thumb, four big buttons under the right.
//   PUNCH  tap: jab, tap again: cross. Keep holding: a power cross.
//   KICK   tap: body. Swipe up: head, down: leg. Keep holding: more power.
//   BLOCK  hold: head. Slide down while holding: body.
//   DODGE  steps where the stick points, or back.
//   RAGE   only there while the meter is full.
const HOLD_MS = 200
const SWIPE = 18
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

  // down(e), move(e, dx, dy) and up() with the finger followed wherever it goes.
  const btn = (cls, label, { down, move, up }) => {
    const b = el('button', `ft-btn ${cls}`, label)
    b.type = 'button'
    let on = null
    let x = 0
    let y = 0
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      if (on !== null) return
      on = e.pointerId
      x = e.clientX
      y = e.clientY
      capture(b, on)
      b.classList.add('on')
      down()
    })
    b.addEventListener('pointermove', (e) => e.pointerId === on && move?.(e.clientX - x, e.clientY - y))
    const end = (e) => {
      if (e.pointerId !== on) return
      on = null
      b.classList.remove('on')
      up?.(e.type === 'pointerup')
    }
    for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, end)
    return b
  }
  let punchHold = 0
  const punchBtn = btn('punch', 'PUNCH', {
    down() {
      punch('touch')
      punchHold = setTimeout(() => strike(CROSS, 'touch'), HOLD_MS)
    },
    up() {
      clearTimeout(punchHold)
      letGo('touch')
    },
  })
  let kickHold = 0
  let kicked = false
  const kick = (code) => {
    if (kicked) return
    kicked = true
    clearTimeout(kickHold)
    strike(code, 'touch')
  }
  const kickBtn = btn('kick', '<small>↑ HEAD</small><b>KICK</b><small>↓ LEG</small>', {
    down() {
      kicked = false
      kickHold = setTimeout(() => kick(BODY_KICK), HOLD_MS)
    },
    move(dx, dy) {
      if (Math.hypot(dx, dy) > SWIPE) kick(Math.abs(dy) < Math.abs(dx) ? BODY_KICK : dy < 0 ? HEAD_KICK : LEG_KICK)
    },
    up(lifted) {
      if (lifted) kick(BODY_KICK)
      clearTimeout(kickHold)
      letGo('touch')
    },
  })
  const dodgeBtn = btn('dodge', 'DODGE', { down: () => strike(DODGE) })
  const rageBtn = btn('rage hidden', 'RAGE!', { down: () => strike(RAGE) })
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

  pad.append(rageBtn, dodgeBtn, kickBtn, block, punchBtn)
  box.append(zone, pad)
  root.append(box)
  return {
    rage(on) {
      rageBtn.classList.toggle('hidden', !on)
    },
    show(on) {
      box.classList.toggle('hidden', !on)
      if (!on) {
        release()
        setBlock(0)
        clearTimeout(punchHold)
        clearTimeout(kickHold)
        letGo('touch')
      }
    },
  }
}
