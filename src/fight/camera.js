import { Vector3 } from 'three'

// The fight camera: side-on, low, slightly angled, always framing both fighters, with a clear
// middle. Kicks and zooms are short springs on top. Cinematic shots (`shot`) take over for the
// match show. Reduced motion turns shake and zoom down to almost nothing.
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export const motionScale = () => (reduced.matches ? 0.15 : 1)
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

export class FightCamera {
  constructor(camera) {
    this.camera = camera
    this.angle = 0 // direction from the fighters to the camera, around Y
    this.mid = new Vector3(0, 1, 0)
    this.dist = 5
    this.kick = new Vector3()
    this.kickV = new Vector3()
    this.zoom = 0
    this.zoomV = 0
    this.shakeT = 0
    this.shakeA = 0
    this.close = 0 // 0..1: moved in on a combo or a rage strike
    this.closeT = 0
    this.closeTo = 0
    this.cine = null
    this.time = 0
    this.look = new Vector3()
    this.first = true
    this.floorY = 0
    this.ends = [{ x: 0, z: 0 }, { x: 0, z: 0 }]
    this.safe = { top: 0, bottom: 0 } // fractions of the screen taken by the HUD
    this.whole = false // step back until both bodies fit between those areas (tutorial)
  }

  // Called for impacts: a push along the strike, some shake and a short zoom in.
  punch(nx, nz, power) {
    const m = motionScale()
    this.kickV.x += nx * 2.2 * power * m
    this.kickV.y += -0.5 * power * m
    this.kickV.z += nz * 2.2 * power * m
    this.zoomV += 1.6 * power * m
    this.shake(0.045 * power, 0.22)
  }
  // Leans in for a moment; every further hit of a combo keeps it there.
  lean(amount, time) {
    this.closeTo = Math.max(this.closeT > 0 ? this.closeTo : 0, amount * motionScale())
    this.closeT = time
  }
  shake(amount, time) {
    this.shakeA = Math.max(this.shakeA, amount * motionScale())
    this.shakeT = Math.max(this.shakeT, time)
  }

  // shot: { time, from: {p:[x,y,z], l:[x,y,z], fov}, to: {...}, ease } or { time, fn(u, out) }
  shot(def) {
    this.cine = def ? { ...def, t: 0 } : null
  }
  snap() {
    this.first = true
  }

  update(dt, fa, fb, flip = 1) {
    const a = this.ends[0]
    const b = this.ends[1]
    a.x = fa.cx
    a.z = fa.cz
    b.x = fb.cx
    b.z = fb.cz
    const cam = this.camera
    this.time += dt
    // springs
    for (const ax of ['x', 'y', 'z']) {
      this.kickV[ax] += (-150 * this.kick[ax] - 17 * this.kickV[ax]) * Math.min(dt, 0.033)
      this.kick[ax] += this.kickV[ax] * Math.min(dt, 0.033)
    }
    this.zoomV += (-120 * this.zoom - 18 * this.zoomV) * Math.min(dt, 0.033)
    this.zoom += this.zoomV * Math.min(dt, 0.033)
    this.shakeT -= dt
    if (this.shakeT <= 0) this.shakeA = 0

    this.closeT -= dt
    const goal = this.closeT > 0 ? this.closeTo : 0
    this.close += (goal - this.close) * (1 - Math.exp(-(goal > this.close ? 9 : 2.6) * dt))

    let fov
    if (this.cine) {
      const c = this.cine
      c.t += dt
      const u = clamp(c.t / c.time, 0, 1)
      if (c.fn) fov = c.fn(c.ease === false ? u : ease(u), cam.position, this.look) ?? 40
      else {
        const e = c.ease === false ? u : ease(u)
        const to = c.to ?? c.from
        cam.position.set(lerp(c.from.p[0], to.p[0], e), lerp(c.from.p[1], to.p[1], e), lerp(c.from.p[2], to.p[2], e))
        this.look.set(lerp(c.from.l[0], to.l[0], e), lerp(c.from.l[1], to.l[1], e), lerp(c.from.l[2], to.l[2], e))
        fov = lerp(c.from.fov ?? 40, to.fov ?? c.from.fov ?? 40, e)
      }
      this.first = true
    } else {
      const portrait = cam.aspect < 0.9
      fov = portrait ? 46 : 38
      const dx = b.x - a.x
      const dz = b.z - a.z
      const gap = Math.hypot(dx, dz)
      // `flip` keeps the local player on the left of the screen.
      let want = Math.atan2(dx * flip, dz * flip) - Math.PI / 2
      want -= 0.16 // slightly off the exact side
      if (gap < 0.7) want = this.angle // lying on top of each other: hold still
      let diff = Math.atan2(Math.sin(want - this.angle), Math.cos(want - this.angle))
      const mx = (a.x + b.x) / 2
      const mz = (a.z + b.z) / 2
      // Fit both fighters plus a margin into the width that is left.
      const half = Math.tan((fov * Math.PI) / 360) * cam.aspect
      const need = (Math.max(gap, 1.2) / 2 + (portrait ? 0.62 : 1.15)) / half
      const tall = this.whole ? 2.5 / (2 * Math.tan((fov * Math.PI) / 360) * Math.max(0.3, 1 - this.safe.top - this.safe.bottom)) : 0
      const wantDist = clamp(Math.max(need, tall), portrait ? 4.2 : 4.9, 9)
      if (this.first) {
        this.angle = want
        this.mid.set(mx, 0, mz)
        this.dist = wantDist
        this.first = false
        diff = 0
      }
      // Turning is slow and capped, so circling never spins the view.
      const turn = diff * (1 - Math.exp(-3.2 * dt))
      this.angle += clamp(turn, -1.1 * dt, 1.1 * dt)
      const f = 1 - Math.exp(-6 * dt)
      this.mid.x += (mx - this.mid.x) * f
      this.mid.z += (mz - this.mid.z) * f
      this.dist += (wantDist - this.dist) * (1 - Math.exp(-3.5 * dt))
      const d = this.dist * (1 - clamp(this.zoom, -0.05, 0.16)) * (1 - 0.17 * this.close)
      const y = this.floorY + (portrait ? 1.3 : 1.18)
      cam.position.set(this.mid.x + Math.sin(this.angle) * d, y + 0.22, this.mid.z + Math.cos(this.angle) * d)
      // Shift the picture up or down so the HUD never covers the fighters.
      const shift = (this.safe.bottom - this.safe.top) * d * Math.tan((fov * Math.PI) / 360)
      this.look.set(this.mid.x, y - 0.2 - shift, this.mid.z)
      cam.position.y -= shift * 0.85
    }
    cam.position.x += this.kick.x * 0.1
    cam.position.y += this.kick.y * 0.1
    cam.position.z += this.kick.z * 0.1
    if (this.shakeA > 0) {
      const s = this.shakeA * clamp(this.shakeT / 0.2, 0, 1)
      cam.position.x += Math.sin(this.time * 91) * s
      cam.position.y += Math.sin(this.time * 113 + 1) * s
    }
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.lookAt(this.look)
  }
}
