import { BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { GYM } from './config.js'
import { bake } from './bake.js'
import { neon, put, solidBox, solidPole } from './propkit.js'
import { paintPlanks, toTexture } from './textures.js'
import { drawEmblem } from './arena/arena.js'
import * as audio from './audio.js'

// The fight gym: the lobby all 50 players share. A practice ring, a row of heavy bags to hit,
// weights, lockers and a big screen that shows live fights. Static parts are baked to one mesh per
// material; only the bags move.
const FONT = (px) => `italic 900 ${px}px "Barlow Condensed", "Arial Narrow", Impact, sans-serif`
export const BAGS = [-9, -5.6, -2.2, 1.2].map((x) => ({ x, z: -9.6 }))
export const RING = { x: 9.5, z: -5.5, size: 6.4, height: 0.55 }
export const SCREEN = { x: 0, z: 12.6 }

function banner(text, bg, fg, w = 512, h = 160) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  const draw = () => {
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
    g.fillStyle = fg
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let px = h * 0.72
    g.font = FONT(px)
    const m = g.measureText(text).width
    if (m > w - 40) g.font = FONT((px *= (w - 40) / m))
    g.fillText(text, w / 2, h * 0.54)
  }
  draw()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  document.fonts?.load?.(FONT(60)).then(() => {
    draw()
    t.needsUpdate = true
  }).catch(() => {})
  return new MeshBasicMaterial({ map: t })
}

export function buildGym(scene) {
  const { width, depth, wallHeight, wallThickness: t, floorTile } = GYM
  const root = new Group()
  const planks = paintPlanks()
  const floorMat = new MeshStandardMaterial({ map: toTexture(planks.color, { srgb: true }), normalMap: toTexture(planks.normal), color: new Color(GYM.floorTint), roughness: 0.75 })
  for (const tex of [floorMat.map, floorMat.normalMap]) tex.repeat.set(width / floorTile, depth / floorTile)
  put(root, new PlaneGeometry(width, depth), floorMat).rotation.x = -Math.PI / 2

  const std = (color, extra) => new MeshStandardMaterial({ color, roughness: 0.8, ...extra })
  const wallMat = std(GYM.wall, { roughness: 0.9 })
  const brick = std('#3a2f2e')
  const steel = std('#5b606c', { metalness: 0.7, roughness: 0.4 })
  const black = std('#15161b')
  const redPad = std('#b5121a', { roughness: 0.45 })
  const bluePad = std('#143fb8', { roughness: 0.45 })
  const red = neon(GYM.red, GYM.trimGlow)
  const blue = neon(GYM.blue, GYM.trimGlow)
  const hw = width / 2
  const hd = depth / 2
  for (const s of [
    { x: 0, z: -hd - t / 2, sx: width + t * 2, sz: t }, { x: 0, z: hd + t / 2, sx: width + t * 2, sz: t },
    { x: -hw - t / 2, z: 0, sx: t, sz: depth, trim: red }, { x: hw + t / 2, z: 0, sx: t, sz: depth, trim: blue },
  ]) {
    put(root, new BoxGeometry(s.sx, wallHeight, s.sz), wallMat, s.x, wallHeight / 2, s.z)
    put(root, new BoxGeometry(s.sx - (s.sz === t ? t * 2 : 0) + 0.06, 1.3, s.sz + 0.06), brick, s.x, 0.65, s.z)
    solidBox(s.sx / 2, wallHeight / 2, s.sz / 2, s.x, wallHeight / 2, s.z)
    if (s.trim) put(root, new BoxGeometry(0.08, 0.16, depth - 2), s.trim, s.x - Math.sign(s.x) * (t / 2 + 0.04), GYM.trimHeight, 0, false)
  }
  solidBox(hw + t, 0.5, hd + t, 0, -0.5, 0)

  // Practice ring with a low stage and ropes.
  const R = RING
  put(root, new BoxGeometry(R.size, R.height, R.size), black, R.x, R.height / 2, R.z)
  put(root, new BoxGeometry(R.size - 0.3, 0.05, R.size - 0.3), std('#8d909b', { roughness: 0.95 }), R.x, R.height + 0.02, R.z)
  solidBox(R.size / 2, R.height / 2, R.size / 2, R.x, R.height / 2, R.z)
  put(root, new BoxGeometry(1.4, R.height / 2, 0.6), steel, R.x - R.size / 2 - 0.3, R.height / 4, R.z).rotation.y = Math.PI / 2
  solidBox(0.3, R.height / 4, 0.7, R.x - R.size / 2 - 0.3, R.height / 4, R.z)
  const h = R.size / 2 - 0.25
  for (const [x, z, m] of [[-h, -h, redPad], [h, h, bluePad], [-h, h, black], [h, -h, black]]) {
    put(root, new BoxGeometry(0.26, 1.35, 0.26), m, R.x + x, R.height + 0.68, R.z + z)
    solidPole(0.2, 4, R.x + x, R.z + z)
  }
  for (const y of [0.45, 0.8, 1.15]) {
    for (const s of [-1, 1]) put(root, new BoxGeometry(h * 2, 0.05, 0.05), y === 0.8 ? steel : redPad, R.x, R.height + y, R.z + s * h)
    put(root, new BoxGeometry(0.05, 0.05, h * 2), y === 0.8 ? steel : redPad, R.x + h, R.height + y, R.z)
  }

  // Bag frame, weights, benches, lockers.
  put(root, new BoxGeometry(13, 0.16, 0.16), steel, -3.9, 4.2, -9.6)
  for (const x of [-10.4, 2.6]) {
    put(root, new BoxGeometry(0.18, 4.2, 0.18), steel, x, 2.1, -9.6)
    solidPole(0.2, 4, x, -9.6)
  }
  for (let i = 0; i < 6; i++) {
    const x = -16.6
    const z = -6 + i * 1.5
    put(root, new BoxGeometry(0.5, 0.06, 1.3), steel, x, 0.75, z)
    for (const s of [-1, 1]) for (const k of [0, 1]) {
      const p = put(root, new CylinderGeometry(0.16 + i * 0.018, 0.16 + i * 0.018, 0.14, 12), black, x + (k ? 0.17 : -0.17), 0.95, z + s * 0.3)
      p.rotation.x = Math.PI / 2
    }
  }
  solidBox(0.45, 0.6, 4.6, -16.6, 0.6, -2.2)
  for (let i = 0; i < 9; i++) {
    put(root, new BoxGeometry(0.92, 2.3, 0.7), i % 3 === 1 ? redPad : i % 3 === 2 ? bluePad : steel, 8.6 + i * 0.96, 1.15, 12.6)
    put(root, new BoxGeometry(0.5, 0.05, 0.02), black, 8.6 + i * 0.96, 1.9, 12.24)
  }
  solidBox(4.4, 1.2, 0.4, 12.4, 1.2, 12.6)
  for (const x of [-12, -8.4]) {
    put(root, new BoxGeometry(2.6, 0.1, 0.55), std('#6e4a2c'), x, 0.52, 11.6)
    for (const s of [-1, 1]) put(root, new BoxGeometry(0.1, 0.5, 0.5), black, x + s * 1.1, 0.25, 11.6)
    solidBox(1.3, 0.28, 0.28, x, 0.28, 11.6)
  }
  for (const [x, z] of [[-8, -3], [0, -3], [8, 3], [-8, 5], [0, 5]]) {
    put(root, new BoxGeometry(2.6, 0.08, 0.3), neon('#ffe9c8', 2.2), x, wallHeight - 0.35, z, false)
    put(root, new BoxGeometry(2.8, 0.12, 0.5), black, x, wallHeight - 0.24, z, false)
  }
  const hall = bake(root, true)
  hall.traverse((o) => o.isMesh && (o.receiveShadow = true))
  scene.add(hall)

  // Signs, invented brands only.
  const sign = (text, bg, fg, w, hgt, x, y, z, ry = 0) => {
    const m = new Mesh(new PlaneGeometry(w, hgt), banner(text, bg, fg, 512, Math.round((512 * hgt) / w)))
    m.position.set(x, y, z)
    m.rotation.y = ry
    scene.add(m)
  }
  sign('RAGDOLL MMA CLUB', '#101218', '#ffcf4a', 11, 1.7, -3.9, 5.7, -hd + 0.03)
  sign('HANDS UP. CHIN DOWN.', '#b5121a', '#ffffff', 7, 1.1, -hw + 0.03, 5.1, 0, Math.PI / 2)
  sign('OUCH! ICE PACKS', '#143fb8', '#ffffff', 6, 1, hw - 0.03, 5.1, 3, -Math.PI / 2)
  sign('SOGGY SOCKS', '#e8b33a', '#15161b', 4.4, 0.9, 12.4, 3.6, hd - 0.03, Math.PI)

  // Big screen.
  const sc = document.createElement('canvas')
  sc.width = 1024
  sc.height = 512
  const screenTex = new CanvasTexture(sc)
  screenTex.colorSpace = SRGBColorSpace
  const frame = new Mesh(new BoxGeometry(8.4, 4.4, 0.2), black)
  frame.position.set(SCREEN.x, 3.7, hd - 0.12)
  const face = new Mesh(new PlaneGeometry(8, 4), new MeshBasicMaterial({ map: screenTex, toneMapped: false }))
  face.position.set(SCREEN.x, 3.7, hd - 0.24)
  face.rotation.y = Math.PI
  scene.add(frame, face)
  let shown = ''

  // Heavy bags: damped pendulums.
  const bagMat = [redPad, black, bluePad, black]
  const bags = BAGS.map((b, i) => {
    const g = new Group()
    g.position.set(b.x, 4.15, b.z)
    const bag = put(g, new CylinderGeometry(0.38, 0.36, 1.7, 14), bagMat[i], 0, -2.55, 0)
    put(g, new CylinderGeometry(0.385, 0.385, 0.16, 14), std('#d9d6cc'), 0, -2.0, 0)
    put(g, new CylinderGeometry(0.02, 0.02, 1.7, 5), steel, 0, -0.85, 0)
    scene.add(g)
    solidPole(0.42, 3.4, b.x, b.z)
    return { ...b, g, bag, ax: 0, az: 0, vx: 0, vz: 0, wob: 0 }
  })

  return {
    bags,
    hitBag(i, dx, dz, power = 1) {
      const b = bags[i]
      if (!b) return
      b.vx += dz * 3.6 * power
      b.vz -= dx * 3.6 * power
      b.wob = 1
      audio.play(power > 1 ? 'gloveHeavy' : 'gloveLight', { gain: 0.8 })
      audio.play('body', { gain: 0.5 })
    },
    // lines: up to four rows of text, or null for the emblem
    screen(lines) {
      const key = lines ? lines.map((l) => l.text).join('|') : 'emblem'
      if (key === shown) return
      shown = key
      const g = sc.getContext('2d')
      g.fillStyle = '#06080e'
      g.fillRect(0, 0, 1024, 512)
      if (!lines) {
        drawEmblem(g, 512, 225, 175, '#ffffff', '#e4141d')
        g.fillStyle = '#ffcf4a'
        g.font = FONT(64)
        g.textAlign = 'center'
        g.fillText('NO LIVE FIGHTS. START ONE!', 512, 478)
      } else {
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        lines.forEach((l, i) => {
          let px = l.size ?? 90
          g.font = FONT(px)
          const w = g.measureText(l.text).width
          if (w > 960) g.font = FONT((px *= 960 / w))
          g.fillStyle = l.color ?? '#fff'
          g.fillText(l.text, 512, 256 + (i - (lines.length - 1) / 2) * 118)
        })
      }
      screenTex.needsUpdate = true
    },
    update(dt) {
      for (const b of bags) {
        b.vx += (-14 * b.ax - 1.3 * b.vx) * dt
        b.vz += (-14 * b.az - 1.3 * b.vz) * dt
        b.ax += b.vx * dt
        b.az += b.vz * dt
        b.g.rotation.set(b.ax, 0, b.az)
        b.wob *= Math.exp(-7 * dt)
        b.bag.scale.set(1 + b.wob * 0.1, 1 - b.wob * 0.05, 1 + b.wob * 0.1)
      }
    },
  }
}
