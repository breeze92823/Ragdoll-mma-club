import { BODY_KICK, CROSS, DODGE, HEAD_KICK, JAB, LEG_KICK, RAGE } from '../shared/moves.js'
import { packInput } from '../shared/sim.js'

// Fight controls: keyboard, mouse and (through `touch`) the on-screen buttons, turned into one
// input per tick. Never Ctrl (Ctrl+W closes the tab) and never P (Bloxity's pause menu).
const KEYS = { Space: HEAD_KICK, KeyE: BODY_KICK, KeyQ: LEG_KICK, KeyJ: JAB, KeyK: CROSS, KeyF: DODGE, KeyR: RAGE }
const held = new Set()
export const touch = { x: 0, y: 0, block: 0 }
let active = false
// Presses wait here for the next tick, so two buttons hit together both count.
const QUEUE = 3
const presses = []
// What is still held down after the last strike: a key code, 'mouse0', 'mouse2' or 'touch'.
let holding = ''
let lastPunch = { code: 0, at: 0 }
const listeners = new Set()

export const onStrikePress = (fn) => (listeners.add(fn), () => listeners.delete(fn))
export function strike(code, by = '') {
  if (!active) return
  holding = by
  if (presses.length === QUEUE) presses.pop()
  presses.push(code)
  for (const fn of listeners) fn(code)
}
export const letGo = (by) => {
  if (holding === by) holding = ''
}
// One button for both hands: a jab, and a cross when it follows quickly.
export function punch(by) {
  const now = performance.now()
  const code = lastPunch.code === JAB && now - lastPunch.at < 700 ? CROSS : JAB
  lastPunch = { code, at: now }
  strike(code, by)
}
export function setFightControls(on) {
  active = on
  presses.length = 0
  holding = ''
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
    if (KEYS[e.code]) strike(KEYS[e.code], e.code)
  })
  window.addEventListener('keyup', (e) => {
    held.delete(e.code)
    letGo(e.code)
  })
  window.addEventListener('mouseup', (e) => letGo(`mouse${e.button}`))
  window.addEventListener('blur', () => {
    held.clear()
    holding = ''
  })
  window.addEventListener('mousedown', (e) => {
    if (!active || e.target !== canvas) return
    if (e.button === 0) strike(JAB, 'mouse0')
    else if (e.button === 2) strike(CROSS, 'mouse2')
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
  return packInput(x * c - y * s, -x * s - y * c, block, presses.shift() ?? 0, holding ? 1 : 0)
}
