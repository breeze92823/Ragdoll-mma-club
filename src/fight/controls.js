import { BODY_KICK, CROSS, HEAD_KICK, JAB, LEG_KICK } from '../shared/moves.js'
import { packInput } from '../shared/sim.js'

// Fight controls: keyboard, mouse and (through `touch`) the on-screen buttons, turned into one
// input per tick. Never Ctrl (Ctrl+W closes the tab) and never P (Bloxity's pause menu).
const KEYS = { Space: HEAD_KICK, KeyE: BODY_KICK, KeyQ: LEG_KICK, KeyJ: JAB, KeyK: CROSS }
const held = new Set()
export const touch = { x: 0, y: 0, block: 0 }
let active = false
// Presses wait here for the next tick, so two buttons hit together both count.
const QUEUE = 3
const presses = []
const listeners = new Set()

export const onStrikePress = (fn) => (listeners.add(fn), () => listeners.delete(fn))
export function strike(code) {
  if (!active) return
  if (presses.length === QUEUE) presses.pop()
  presses.push(code)
  for (const fn of listeners) fn(code)
}
export function setFightControls(on) {
  active = on
  presses.length = 0
  held.clear()
  touch.x = touch.y = touch.block = 0
}
export const fightControlsOn = () => active

const isField = (t) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
export function installFightControls(canvas) {
  window.addEventListener('keydown', (e) => {
    if (!active || isField(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    held.add(e.code)
    if (KEYS[e.code]) strike(KEYS[e.code])
  })
  window.addEventListener('keyup', (e) => held.delete(e.code))
  window.addEventListener('blur', () => held.clear())
  window.addEventListener('mousedown', (e) => {
    if (!active || e.target !== canvas) return
    if (e.button === 0) strike(JAB)
    else if (e.button === 2) strike(CROSS)
  })
  window.addEventListener('contextmenu', (e) => e.preventDefault())
  window.addEventListener('selectstart', (e) => !isField(e.target) && e.preventDefault())
  window.addEventListener('dblclick', (e) => !isField(e.target) && e.preventDefault())
}

// Screen directions -> world, using the camera's angle: right on the stick is right on the screen.
export function readInput(cameraAngle) {
  let x = touch.x
  let y = touch.y
  if (held.has('KeyD') || held.has('ArrowRight')) x += 1
  if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1
  if (held.has('KeyW') || held.has('ArrowUp')) y += 1
  if (held.has('KeyS') || held.has('ArrowDown')) y -= 1
  const len = Math.hypot(x, y)
  if (len > 1) {
    x /= len
    y /= len
  }
  const block = held.has('KeyC') || touch.block === 2 ? 2 : held.has('ShiftLeft') || held.has('ShiftRight') || touch.block === 1 ? 1 : 0
  const s = Math.sin(cameraAngle)
  const c = Math.cos(cameraAngle)
  return packInput(x * c - y * s, -x * s - y * c, block, presses.shift() ?? 0)
}
