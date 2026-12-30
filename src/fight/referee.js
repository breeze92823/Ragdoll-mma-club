import { Vector3 } from 'three'
import { Fighter } from './fighter.js'
import * as P from './poses.js'

// The referee: keeps to the far side of the fight, counts over a downed fighter and waves it off.
// He never stands between the camera and the action.
const want = new Vector3()
export class Referee extends Fighter {
  constructor(scene) {
    super(scene, 2)
    this.mode = 'watch'
    this.x = 0
    this.z = -2.4
  }
  // focus: the point he looks at; cameraAngle: where the camera is, around the fighters.
  direct(dt, focus, cameraAngle, mode, downAt) {
    this.mode = mode
    const r = mode === 'count' ? 1.15 : 2.1
    const at = mode === 'count' && downAt ? downAt : focus
    // Opposite the camera, a little to the side.
    const a = cameraAngle + Math.PI + 0.42
    want.set(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r)
    const out = Math.hypot(want.x, want.z)
    if (out > 4.1) want.multiplyScalar(4.1 / out)
    const dx = want.x - this.x
    const dz = want.z - this.z
    const d = Math.hypot(dx, dz)
    const speed = Math.min(mode === 'count' ? 4 : 2.6, d * 3)
    const moving = d > (this.walkSpeed ? 0.12 : 0.55)
    if (moving) {
      this.x += (dx / d) * speed * dt
      this.z += (dz / d) * speed * dt
    }
    this.walkSpeed = moving ? speed : 0
    const lx = moving && mode !== 'count' ? dx : at.x - this.x
    const lz = moving && mode !== 'count' ? dz : at.z - this.z
    const l = Math.hypot(lx, lz) || 1
    const k = 1 - Math.exp(-7 * dt)
    this.fx += (lx / l - this.fx) * k
    this.fz += (lz / l - this.fz) * k
    this.script = { pose: mode === 'count' ? P.REF_COUNT : mode === 'stop' ? P.REF_PART : P.REF_WATCH, k: 9 }
    this.update(dt)
  }
}
