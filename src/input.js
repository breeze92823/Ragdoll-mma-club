// Keyboard + mouse. WASD/arrows move (camera-relative, consumed by player.js),
// mouse look while pointer-locked (click grabs, Esc releases; drag where it is
// refused or not yet granted) and wheel
// zoom (consumed by camera.js), edge-triggered actions cleared by their consumer.
// Touch controls (touch.js) write look/zoom/jump directly and move/sprint via
// setTouchMove/setTouchSprint, which are merged with the keys here.
export const inputState = {
  move: { x: 0, z: 0 }, // x = strafe (+ right), z = forward (+ forward)
  look: { dx: 0, dy: 0 }, // raw pixels since the camera last read them
  zoom: 0, // wheel notches since the camera last read them (+ = away)
  sprint: false,
  jump: false, // edge: cleared by player.js
  frozen: false, // a window is open: the camera ignores look and zoom
}

// Everything that opens over the game and is clicked: panels, Daily Rewards, the video offer, the
// death screen and challenge banners. A new window only needs its class added here.
const WINDOWS = ['panel', 'daily', 'offer', 'fallen', 'banner'].map((c) => `#ui .${c}:not(.hidden)`).join(',')

// While one is open the cursor is free and the camera holds still.
function watchWindows() {
  const check = () => {
    const open = !!document.querySelector(WINDOWS)
    if (open === inputState.frozen) return
    inputState.frozen = open
    if (!open) return
    orbiting = false
    if (isLocked()) document.exitPointerLock?.()
  }
  new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  check()
}

// One wheel notch per WheelEvent.deltaMode (pixels, lines, pages), so a trackpad
// and a mouse zoom at the same rate.
const NOTCH_PER_DELTA = [1 / 100, 1 / 3, 1]

const held = new Set()
const keyActions = new Map() // code -> fn, for one-shot keys (mode toggle, respawn...)
let enabled = false // on only in the gym: menus, fights and results need the cursor
let orbiting = false // right-drag fallback where pointer lock is refused
let rightLock = false // the lock was taken by a right-drag and ends with it
let dropLock = false // that drag ended before its lock landed: let go as soon as it does
let canvas = null
const touch = { x: 0, z: 0, sprint: false }

export const isLocked = () => !!canvas && document.pointerLockElement === canvas
// Pointer lock can reject (sandboxed frame, post-Escape cooldown); that is not a fault.
export function requestLock() {
  if (!enabled || inputState.frozen || !canvas || isLocked()) return
  dropLock = false
  const r = canvas.requestPointerLock?.()
  if (r instanceof Promise) r.catch(() => {})
}

function endRightLock() {
  if (!rightLock) return
  rightLock = false
  if (isLocked()) document.exitPointerLock?.()
  else dropLock = true
}

// Registers a one-shot key (fires on keydown, never on auto-repeat).
export function onKey(code, fn) {
  keyActions.set(code, fn)
}

export function setLobbyInput(on) {
  enabled = on
  if (!on) {
    held.clear()
    orbiting = false
    inputState.jump = false
    if (isLocked()) document.exitPointerLock?.()
  }
  recomputeMove()
}

function recomputeMove() {
  let x = 0
  let z = 0
  if (held.has('KeyW') || held.has('ArrowUp')) z += 1
  if (held.has('KeyS') || held.has('ArrowDown')) z -= 1
  if (held.has('KeyD') || held.has('ArrowRight')) x += 1
  if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1
  inputState.move.x = Math.max(-1, Math.min(1, x + touch.x))
  inputState.move.z = Math.max(-1, Math.min(1, z + touch.z))
  inputState.sprint = held.has('ShiftLeft') || held.has('ShiftRight') || touch.sprint
}

// Joystick vector, each axis -1..1 (analog: a half tilt walks at half speed).
export function setTouchMove(x, z) {
  touch.x = x
  touch.z = z
  recomputeMove()
}

export function setTouchSprint(on) {
  touch.sprint = on
  recomputeMove()
}

export function install(showMenu, canvasEl) {
  canvas = canvasEl
  watchWindows()
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) return
    orbiting = false
    // Nothing may hold the cursor outside the gym or under a window: a lock can land late, and
    // Bloxity takes it again by itself when its menu closes.
    if (!enabled || inputState.frozen || dropLock) document.exitPointerLock?.()
    dropLock = false
  })
  document.addEventListener('pointerlockerror', () => (dropLock = false))
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Escape') {
      showMenu()
      return
    }
    if (!enabled) return
    held.add(e.code)
    if (e.code === 'Space') inputState.jump = true
    keyActions.get(e.code)?.()
    recomputeMove()
  })
  window.addEventListener('keyup', (e) => {
    held.delete(e.code)
    recomputeMove()
  })
  window.addEventListener('pointerdown', (e) => {
    if (!enabled || inputState.frozen) return
    const onWorld = e.target === canvas
    if (e.button === 2 && !isLocked()) {
      orbiting = true
      // Locked while held: let go outside the game's frame, the page around it would open its menu.
      if (onWorld && e.pointerType === 'mouse') {
        requestLock()
        rightLock = true
      }
    }
    if (e.button === 0 && onWorld && e.pointerType === 'mouse') {
      // A click on the world takes the cursor (Esc gives it back; never on touch: there is no
      // cursor). Until the lock lands (or where it is refused) the drag turns the camera instead.
      requestLock()
      if (!isLocked()) orbiting = true
    }
  })
  window.addEventListener('pointerup', (e) => {
    if (e.button === 0 || e.button === 2) orbiting = false
    endRightLock()
  })
  window.addEventListener('pointermove', (e) => {
    if (!orbiting && !isLocked()) return
    inputState.look.dx += e.movementX || 0
    inputState.look.dy += e.movementY || 0
  })
  // Only the game world zooms: a wheel over a HUD panel must not also move the camera.
  window.addEventListener(
    'wheel',
    (e) => {
      if (!enabled || e.target !== canvas) return
      e.preventDefault()
      inputState.zoom += e.deltaY * (NOTCH_PER_DELTA[e.deltaMode] ?? NOTCH_PER_DELTA[0])
    },
    { passive: false },
  )
  window.addEventListener('blur', () => {
    endRightLock()
    held.clear()
    orbiting = false
    inputState.jump = false
    recomputeMove()
  })
}
