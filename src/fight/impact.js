import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Points, RingGeometry, ShaderMaterial, Sprite, SpriteMaterial, Vector3 } from 'three'
import { paintImpact, paintSoftDot } from '../textures.js'

// Sweat, sparks, flashes, shockwaves and glove trails. Everything is allocated once here and
// reused; nothing is created while a fight runs. Particles are a single draw call.
const MAX = 420
const RINGS = 5
const FLASHES = 6
const TRAIL = 14
const tmp = new Vector3()

export class Effects {
  constructor(scene) {
    this.quality = 1
    this.scene = scene
    this.pos = new Float32Array(MAX * 3)
    this.vel = new Float32Array(MAX * 3)
    this.col = new Float32Array(MAX * 4)
    this.size = new Float32Array(MAX)
    this.life = new Float32Array(MAX)
    this.max = new Float32Array(MAX)
    this.grav = new Float32Array(MAX)
    this.next = 0
    const geo = (this.geo = new BufferGeometry())
    const attr = (name, arr, n) => geo.setAttribute(name, new BufferAttribute(arr, n).setUsage(DynamicDrawUsage))
    attr('position', this.pos, 3)
    attr('tint', this.col, 4)
    attr('size', this.size, 1)
    this.dot = new CanvasTexture(paintSoftDot(64))
    this.mat = new ShaderMaterial({
      uniforms: { map: { value: this.dot }, scale: { value: 600 } },
      vertexShader: `attribute vec4 tint; attribute float size; varying vec4 vTint; uniform float scale;
        void main(){ vTint=tint; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/max(.1,-p.z); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vTint;
        void main(){ float a=texture2D(map,gl_PointCoord).a*vTint.a; if(a<.01) discard; gl_FragColor=vec4(vTint.rgb,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    })
    this.points = new Points(geo, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
    scene.add(this.points)

    this.star = new CanvasTexture(paintImpact())
    this.flashes = Array.from({ length: FLASHES }, () => {
      const s = new Sprite(new SpriteMaterial({ map: this.star, blending: AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }))
      s.visible = false
      s.renderOrder = 6
      scene.add(s)
      return { s, t: 1, len: 0.12, size: 1 }
    })
    const ring = new RingGeometry(0.93, 1, 48)
    this.rings = Array.from({ length: RINGS }, () => {
      const m = new Mesh(ring, new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
      m.visible = false
      m.renderOrder = 6
      scene.add(m)
      return { m, t: 1, len: 0.3, size: 1, flat: false }
    })
    this.trails = [0, 1].map(() => {
      const g = new BufferGeometry()
      const p = new Float32Array(TRAIL * 2 * 3)
      const c = new Float32Array(TRAIL * 2 * 4)
      g.setAttribute('position', new BufferAttribute(p, 3).setUsage(DynamicDrawUsage))
      g.setAttribute('color', new BufferAttribute(c, 4).setUsage(DynamicDrawUsage))
      const idx = []
      for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
      g.setIndex(idx)
      const mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
      mesh.frustumCulled = false
      mesh.renderOrder = 4
      mesh.visible = false
      scene.add(mesh)
      return { mesh, p, c, hist: Array.from({ length: TRAIL }, () => new Vector3()), n: 0, heat: 0, color: new Color() }
    })
    this.floorY = 0
  }

  emit(x, y, z, vx, vy, vz, r, g, b, a, size, life, grav = -9) {
    const i = this.next
    this.next = (i + 1) % MAX
    this.pos.set([x, y, z], i * 3)
    this.vel[i * 3] = vx
    this.vel[i * 3 + 1] = vy
    this.vel[i * 3 + 2] = vz
    this.col[i * 4] = r
    this.col[i * 4 + 1] = g
    this.col[i * 4 + 2] = b
    this.col[i * 4 + 3] = a
    this.size[i] = size
    this.life[i] = this.max[i] = life
    this.grav[i] = grav
  }
  // Drops of sweat thrown along the strike.
  sweat(p, nx, nz, power, up = 1) {
    const n = Math.round((5 + 26 * power) * this.quality)
    for (let i = 0; i < n; i++) {
      const s = (1.2 + Math.random() * 4.2) * (0.5 + power * 0.7)
      this.emit(p.x, p.y, p.z, nx * s + (Math.random() - 0.5) * 2.4, (Math.random() * 2.6 + 0.4) * up * (0.6 + power * 0.5), nz * s + (Math.random() - 0.5) * 2.4, 0.86, 0.94, 1, 0.75, 0.022 + Math.random() * 0.035, 0.45 + Math.random() * 0.4)
    }
  }
  sparks(p, color, count, speed = 4, size = 0.05, life = 0.4, grav = -5) {
    const c = tmpColor.set(color)
    const n = Math.round(count * this.quality)
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1
      const a = Math.random() * 6.283
      const r = Math.sqrt(1 - u * u)
      const s = speed * (0.35 + Math.random() * 0.8)
      this.emit(p.x, p.y, p.z, r * Math.cos(a) * s, u * s, r * Math.sin(a) * s, c.r * 1.6, c.g * 1.6, c.b * 1.6, 1, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.7), grav)
    }
  }
  dust(x, z, count = 26) {
    const n = Math.round(count * this.quality)
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283
      const s = 1 + Math.random() * 2.2
      this.emit(x, this.floorY + 0.06, z, Math.cos(a) * s, 0.3 + Math.random() * 0.8, Math.sin(a) * s, 0.75, 0.72, 0.68, 0.3, 0.16 + Math.random() * 0.2, 0.7 + Math.random() * 0.4, -0.6)
    }
  }
  // Bought effects: one big burst, or a trickle along a walkout lane.
  burst(kind, p, color, amount = 1) {
    const n = (k) => Math.round(k * amount * this.quality)
    if (kind === 'confetti' || kind === 'cash') {
      const colors = kind === 'cash' ? ['#5fdc7a', '#3fae58', '#c9f7d2'] : [color, '#ff4a6a', '#4aa8ff', '#6bff8f', '#ffffff']
      for (let i = 0; i < n(90); i++) {
        const c = tmpColor.set(colors[i % colors.length])
        this.emit(p.x + (Math.random() - 0.5) * 3, p.y + Math.random() * 0.8, p.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3.4, Math.random() * 2.2, (Math.random() - 0.5) * 3.4, c.r, c.g, c.b, 1, kind === 'cash' ? 0.09 : 0.06, 2 + Math.random(), -2.4)
      }
    } else if (kind === 'fire') {
      for (let i = 0; i < n(110); i++) {
        const a = Math.random() * 6.283
        this.emit(p.x + Math.cos(a) * 0.3, 0.1 + Math.random() * 0.4, p.z + Math.sin(a) * 0.3, Math.cos(a) * 2.4, 2 + Math.random() * 5, Math.sin(a) * 2.4, 2.2, 0.7 + Math.random() * 0.7, 0.1, 0.9, 0.12 + Math.random() * 0.14, 0.5 + Math.random() * 0.6, 1)
      }
    } else if (kind === 'shock') {
      for (const [size, len] of [[2, 0.4], [3.6, 0.6], [5.4, 0.85]]) this.ring(p, size, color, len)
      this.sparks(p, color, 60, 8, 0.06, 0.8)
    } else if (kind === 'stars') this.sparks(p, color, 90, 4.4, 0.09, 1.5, -2)
    else this.sparks(p, color, 40, 6, 0.06, 0.8)
  }
  lane(kind, x, dt, color) {
    this.laneT = (this.laneT ?? 0) + dt * 60 * this.quality
    while (this.laneT > 1) {
      this.laneT -= 1
      const c = tmpColor.set(color)
      const z = Math.random() < 0.5 ? -1.7 : 1.7
      const at = x + (Math.random() - 0.5) * 5
      if (kind === 'smoke') this.emit(at, this.floorY + 0.1, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 0.6, 0.25, 0, c.r, c.g, c.b, 0.16, 0.7, 1.6, 0.05)
      else if (kind === 'confetti') this.emit(at, this.floorY + 3.4, (Math.random() - 0.5) * 3, 0, 0, 0, Math.random(), Math.random(), 1, 1, 0.06, 2, -1.6)
      else this.emit(at, this.floorY + 0.05, z, (Math.random() - 0.5) * 0.6, 2.6 + Math.random() * 2, -Math.sign(z) * 0.4, c.r * 1.8, c.g * 1.8, c.b * 1.8, 1, kind === 'fire' ? 0.16 : 0.05, 0.7, kind === 'fire' ? 0.5 : -5)
    }
  }
  flash(p, size, color = '#ffffff', len = 0.12) {
    const f = this.flashes.reduce((a, b) => (b.t / b.len > a.t / a.len ? b : a))
    f.t = 0
    f.len = len
    f.size = size
    f.s.position.copy(p)
    f.s.material.color.set(color)
    f.s.material.rotation = Math.random() * 3
    f.s.visible = true
  }
  ring(p, size, color = '#ffffff', len = 0.3, flat = false) {
    const r = this.rings.reduce((a, b) => (b.t / b.len > a.t / a.len ? b : a))
    r.t = 0
    r.len = len
    r.size = size
    r.flat = flat
    r.m.position.copy(p)
    r.m.material.color.set(color)
    r.m.visible = true
  }
  // Ribbon behind a striking glove or foot.
  trail(i, p, heat, color) {
    const t = this.trails[i]
    if (heat > 0.05) {
      if (t.heat <= 0.05) for (const h of t.hist) h.copy(p)
      t.heat = heat
      t.color.set(color)
    }
    t.hist.unshift(t.hist.pop().copy(p))
  }

  // Particles and trails follow slow motion; flashes and rings do not, or they would hide it.
  update(dt, camera, real = dt) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      const k = i * 3
      if (this.life[i] <= 0) {
        this.size[i] = 0
        continue
      }
      this.vel[k + 1] += this.grav[i] * dt
      this.pos[k] += this.vel[k] * dt
      this.pos[k + 1] += this.vel[k + 1] * dt
      this.pos[k + 2] += this.vel[k + 2] * dt
      if (this.pos[k + 1] < this.floorY + 0.01) {
        this.pos[k + 1] = this.floorY + 0.01
        this.vel[k] *= 0.6
        this.vel[k + 1] *= -0.2
        this.vel[k + 2] *= 0.6
      }
      const u = this.life[i] / this.max[i]
      if (u < 0.4) this.col[i * 4 + 3] = Math.min(this.col[i * 4 + 3], u * 2.2)
    }
    for (const a of ['position', 'tint', 'size']) this.geo.attributes[a].needsUpdate = true
    for (const f of this.flashes) {
      if (!f.s.visible) continue
      f.t += real
      const u = f.t / f.len
      if (u >= 1) f.s.visible = false
      else {
        f.s.scale.setScalar(f.size * (0.6 + 0.7 * Math.sqrt(u)))
        f.s.material.opacity = 1 - u * u
      }
    }
    for (const r of this.rings) {
      if (!r.m.visible) continue
      r.t += real
      const u = r.t / r.len
      if (u >= 1) r.m.visible = false
      else {
        r.m.scale.setScalar(r.size * (0.15 + Math.sqrt(u)))
        r.m.material.opacity = (1 - u) ** 2 * 0.7
        if (r.flat) r.m.rotation.set(-Math.PI / 2, 0, 0)
        else r.m.quaternion.copy(camera.quaternion)
      }
    }
    for (const t of this.trails) {
      t.heat *= Math.exp(-dt * 11)
      t.mesh.visible = t.heat > 0.03
      if (!t.mesh.visible) continue
      for (let i = 0; i < TRAIL; i++) {
        const w = 0.13 * (1 - i / TRAIL)
        const h = t.hist[i]
        const a = t.heat * (1 - i / (TRAIL - 1)) * 0.6
        for (let s = 0; s < 2; s++) {
          const k = i * 2 + s
          t.p[k * 3] = h.x
          t.p[k * 3 + 1] = h.y + (s ? w : -w)
          t.p[k * 3 + 2] = h.z
          t.c[k * 4] = t.color.r
          t.c[k * 4 + 1] = t.color.g
          t.c[k * 4 + 2] = t.color.b
          t.c[k * 4 + 3] = a
        }
      }
      t.mesh.geometry.attributes.position.needsUpdate = true
      t.mesh.geometry.attributes.color.needsUpdate = true
    }
  }
  setViewport(h, fov) {
    this.mat.uniforms.scale.value = h / (2 * Math.tan((fov * Math.PI) / 360))
  }
  clear() {
    this.life.fill(0)
    this.size.fill(0)
    for (const f of this.flashes) f.s.visible = false
    for (const r of this.rings) r.m.visible = false
    for (const t of this.trails) t.heat = 0
  }
}
const tmpColor = new Color()
export { tmp }
