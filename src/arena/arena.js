import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Euler, Fog, Group,
  HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Quaternion,
  RepeatWrapping, Scene, SpotLight, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bake } from '../bake.js'
import { neon } from '../propkit.js'
import { fbm, heightToNormal, mulberry32 } from '../textures.js'
import { RULES } from '../shared/moves.js'
import { createCrowd } from './crowd.js'

// The arena: an eight-sided cage on a raised stage in a dark bowl. The canvas is y = 0 and the
// fight happens around the origin; red walks in from -X, blue from +X. Static parts are merged,
// the crowd is instanced, and one shadow-casting spotlight lights the fighters.
const APOTHEM = RULES.cageRadius + 0.75 // fence distance from the centre, matches the ragdoll walls
const SIDE = 2 * APOTHEM * Math.tan(Math.PI / 8)
const FLOOR = -1.25 // the hall floor
const FONT = 'italic 900 %px "Barlow Condensed", "Arial Narrow", Impact, sans-serif'
const RED = '#ff0a12'
const BLUE = '#2a62ff'
// Invented brands only.
const SPONSORS = ['VOLT NOODLES', 'OUCH! ICE PACKS', 'BIG SLEEP BEDS', 'GRITT CHALK', 'SOGGY SOCKS', 'KNUCKLE JAM', 'TWO LEFT FEET SHOES', 'LOUD PAINT CO']

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  return c
}
const texture = (c, srgb = true) => {
  const t = new CanvasTexture(c)
  if (srgb) t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}
const font = (px) => FONT.replace('%', px)

// The club emblem: a boxing glove bursting out of an octagon, drawn from scratch.
export function drawEmblem(g, x, y, r, main = '#14161d', accent = '#d41820') {
  g.save()
  g.translate(x, y)
  const oct = (R) => {
    g.beginPath()
    for (let i = 0; i < 8; i++) g.lineTo(Math.cos((i + 0.5) * (Math.PI / 4)) * R, Math.sin((i + 0.5) * (Math.PI / 4)) * R)
    g.closePath()
  }
  g.lineWidth = r * 0.09
  g.strokeStyle = main
  oct(r)
  g.stroke()
  g.lineWidth = r * 0.025
  oct(r * 0.88)
  g.stroke()
  g.fillStyle = accent
  g.rotate(-0.35)
  g.beginPath()
  g.roundRect(-r * 0.42, -r * 0.5, r * 0.8, r * 0.62, r * 0.26)
  g.roundRect(-r * 0.3, 0, r * 0.62, r * 0.34, r * 0.06)
  g.fill()
  g.beginPath()
  g.roundRect(-r * 0.56, -r * 0.3, r * 0.34, r * 0.42, r * 0.15)
  g.fill()
  g.fillStyle = main
  g.fillRect(-r * 0.32, r * 0.38, r * 0.66, r * 0.12)
  g.restore()
}

function paintCanvasFloor(size) {
  return canvas(size, size, (g, s) => {
    const k = s / 1024
    g.fillStyle = '#9da0a9'
    g.fillRect(0, 0, s, s)
    const rand = mulberry32(3)
    // Scuffs and stains from other nights.
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rand() < 0.6 ? `rgba(70,72,82,${rand() * 0.06})` : `rgba(255,255,255,${rand() * 0.08})`
      g.beginPath()
      g.ellipse(rand() * s, rand() * s, rand() * 60 * k, rand() * 12 * k, rand() * 3.1, 0, 7)
      g.fill()
    }
    g.translate(s / 2, s / 2)
    drawEmblem(g, 0, 0, 158 * k)
    // Club name on a ring round the emblem.
    g.fillStyle = '#14161d'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const text = 'RAGDOLL MMA CLUB  •  RAGDOLL MMA CLUB  •  '
    g.font = font(58 * k)
    for (let i = 0; i < text.length; i++) {
      g.save()
      g.rotate((i / text.length) * Math.PI * 2)
      g.fillText(text[i], 0, -218 * k)
      g.restore()
    }
    // One sponsor facing each side of the cage.
    SPONSORS.forEach((name, i) => {
      g.save()
      g.rotate((i + 0) * (Math.PI / 4))
      g.font = font(i % 2 ? 46 * k : 54 * k)
      g.fillStyle = i % 2 ? '#1b3f9e' : '#a8141b'
      g.fillText(name, 0, 372 * k)
      g.restore()
    })
    g.lineWidth = 10 * k
    g.strokeStyle = 'rgba(20,22,29,0.55)'
    g.beginPath()
    g.arc(0, 0, 300 * k, 0, 7)
    g.stroke()
  })
}

const paintFence = () =>
  canvas(256, 256, (g, s) => {
    g.clearRect(0, 0, s, s)
    g.strokeStyle = '#0c0d10'
    g.lineWidth = 9
    const n = 4
    for (let i = -n; i <= n * 2; i++) {
      g.beginPath()
      g.moveTo((i * s) / n, 0)
      g.lineTo((i * s) / n + s, s)
      g.moveTo((i * s) / n, 0)
      g.lineTo((i * s) / n - s, s)
      g.stroke()
    }
  })

const paintBoards = () =>
  canvas(2048, 128, (g, w, h) => {
    g.fillStyle = '#07080c'
    g.fillRect(0, 0, w, h)
    g.textBaseline = 'middle'
    g.textAlign = 'center'
    const names = ['RAGDOLL MMA CLUB', ...SPONSORS.slice(0, 5)]
    names.forEach((n, i) => {
      g.font = font(74)
      g.fillStyle = ['#ffffff', '#ffcf4a', '#ff4a4a', '#7fb2ff', '#8dffb0', '#ffffff'][i]
      const slot = w / names.length - 40
      const wide = g.measureText(n).width
      if (wide > slot) g.font = font((74 * slot) / wide)
      g.fillText(n, ((i + 0.5) * w) / names.length, h / 2 + 4)
    })
  })

export function createArena(renderer) {
  const scene = new Scene()
  scene.background = new Color('#05060b')
  scene.fog = new Fog('#070913', 14, 52)
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.22
  pmrem.dispose()

  // --- Stage and canvas ---
  const floorTex = texture(paintCanvasFloor(renderer.capabilities.maxTextureSize >= 8192 && !matchMedia('(pointer: coarse)').matches ? 2048 : 1024))
  const weave = texture(heightToNormal(fbm(256, 16, 4, 9), 256, 1.4), false)
  weave.wrapS = weave.wrapT = RepeatWrapping
  weave.repeat.set(9, 9)
  const R = APOTHEM / Math.cos(Math.PI / 8)
  const canvasMat = new MeshStandardMaterial({ map: floorTex, normalMap: weave, normalScale: new Vector2(0.35, 0.35), roughness: 0.92 })
  const mat = new Mesh(new CircleGeometry(R, 8, Math.PI / 8), canvasMat)
  mat.rotation.x = -Math.PI / 2
  mat.receiveShadow = true
  scene.add(mat)

  const dark = new MeshStandardMaterial({ color: '#15171e', roughness: 0.75 })
  const steel = new MeshStandardMaterial({ color: '#4a4f5c', roughness: 0.4, metalness: 0.7 })
  const statics = new Group()
  const add = (geo, m, x = 0, y = 0, z = 0, ry = 0) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    o.rotation.y = ry
    statics.add(o)
    return o
  }
  // Walkway round the cage, its skirt (with moving LED boards) and steps toward both tunnels.
  const deck = new CylinderGeometry(R + 1.25, R + 1.25, 0.12, 8, 1, false, Math.PI / 8)
  add(deck, dark, 0, -0.075, 0)
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) add(new BoxGeometry(0.42, 0.28, 2.2), steel, s * (R + 1.35 + i * 0.4), -0.26 - i * 0.28, 0)
  const boards = texture(paintBoards())
  boards.wrapS = RepeatWrapping
  boards.repeat.set(2, 1)
  const boardMat = new MeshBasicMaterial({ map: boards })
  const skirt = new Mesh(new CylinderGeometry(R + 1.22, R + 1.22, 0.95, 8, 1, true, Math.PI / 8), boardMat)
  skirt.position.y = -0.63
  scene.add(skirt)

  // --- Cage: per side one see-through panel and one solid part, hidden when next to the camera ---
  const fenceTex = texture(paintFence())
  fenceTex.wrapS = fenceTex.wrapT = RepeatWrapping
  fenceTex.repeat.set(7, 3)
  const fenceMat = new MeshStandardMaterial({ map: fenceTex, alphaTest: 0.35, side: DoubleSide, roughness: 0.5, metalness: 0.4, color: '#6b7180' })
  const fenceGeo = new PlaneGeometry(SIDE, 1.75).translate(0, 0.98, 0)
  const rail = mergeGeometries([new RoundedBoxGeometry(SIDE - 0.1, 0.2, 0.22, 2, 0.08).translate(0, 1.95, 0), new RoundedBoxGeometry(SIDE - 0.1, 0.16, 0.18, 2, 0.06).translate(0, 0.08, 0)])
  const post = new RoundedBoxGeometry(0.34, 2.15, 0.34, 3, 0.12).translate(SIDE / 2, 1.06, 0)
  const pads = { r: new MeshStandardMaterial({ color: '#b5121a', roughness: 0.45 }), b: new MeshStandardMaterial({ color: '#143fb8', roughness: 0.45 }), k: new MeshStandardMaterial({ color: '#191b22', roughness: 0.5 }) }
  const sides = Array.from({ length: 8 }, (_, i) => {
    const a = i * (Math.PI / 4)
    const g = new Group()
    g.position.set(Math.sin(a) * APOTHEM, 0, Math.cos(a) * APOTHEM)
    g.rotation.y = a
    const fence = new Mesh(fenceGeo, fenceMat)
    const x = Math.sin(a + Math.PI / 8)
    const postMesh = new Mesh(post, x < -0.7 ? pads.r : x > 0.7 ? pads.b : pads.k)
    const railMesh = new Mesh(rail, Math.sin(a) < -0.9 ? pads.r : Math.sin(a) > 0.9 ? pads.b : pads.k)
    for (const m of [postMesh, railMesh]) m.castShadow = m.receiveShadow = true
    g.add(fence, railMesh, postMesh)
    scene.add(g)
    return { g, fence, postMesh, railMesh, hit: 0, age: 0, dir: new Vector2(Math.sin(a), Math.cos(a)), postDir: new Vector2(Math.sin(a + Math.PI / 8), Math.cos(a + Math.PI / 8)) }
  })
  // Corner stools, outside the fence.
  for (const s of [-1, 1]) {
    const m = s < 0 ? pads.r : pads.b
    // On the hall floor beside the steps: the camera never gets down there.
    add(new CylinderGeometry(0.24, 0.24, 0.1, 14), m, s * 8, FLOOR + 0.55, 1.7)
    add(new CylinderGeometry(0.04, 0.16, 0.5, 8), steel, s * 8, FLOOR + 0.25, 1.7)
    add(new CylinderGeometry(0.13, 0.11, 0.26, 10), steel, s * 8.1, FLOOR + 0.13, 1.2)
  }

  // --- Hall floor, stands, tunnels ---
  const hall = new Mesh(new CircleGeometry(40, 32), new MeshStandardMaterial({ color: '#0d0f16', roughness: 0.45, metalness: 0.2 }))
  hall.rotation.x = -Math.PI / 2
  hall.position.y = FLOOR
  scene.add(hall)
  const rows = []
  const profile = [new Vector2(10.4, FLOOR)]
  for (let i = 0; i < 15; i++) {
    const r = 10.8 + i * 1.02 + (i > 7 ? 1.6 : 0)
    const y = FLOOR + 0.3 + i * 0.46 + (i > 7 ? 1.3 : 0)
    if (i === 8) profile.push(new Vector2(r - 0.5, rows[7].y))
    profile.push(new Vector2(r - 0.45, i ? rows[i - 1].y : FLOOR), new Vector2(r - 0.45, y), new Vector2(r + 0.57, y))
    rows.push({ radius: r, y })
  }
  const standMat = new MeshStandardMaterial({ color: '#141722', roughness: 0.95, side: DoubleSide })
  // The tunnels are cut out of the bowl in the shader.
  standMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCutZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCutZ = position.z;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCutZ;').replace('void main() {', 'void main() {\n if (abs(vCutZ) < 2.35) discard;')
  }
  const stands = new Mesh(new LatheGeometry(profile, 64), standMat)
  scene.add(stands)
  const wall = new Mesh(new CylinderGeometry(29.5, 29.5, 9, 40, 1, true), new MeshStandardMaterial({ color: '#0a0c14', side: DoubleSide, roughness: 1 }))
  wall.position.y = 9
  scene.add(wall)
  const strip = new Mesh(new TorusGeometry(18.55, 0.05, 4, 80), neon('#3b63ff', 1.5))
  strip.rotation.x = Math.PI / 2
  strip.position.y = rows[7].y + 1.15
  scene.add(strip)

  const pillars = [[], []]
  for (const s of [-1, 1]) {
    const glowMat = neon(s < 0 ? RED : BLUE, s < 0 ? 1.25 : 1.9)
    for (let i = 0; i < 7; i++) for (const z of [-1, 1]) pillars[s < 0 ? 0 : 1].push(add(new BoxGeometry(0.16, 3.1, 0.16), glowMat, s * (9.6 + i * 2.3), FLOOR + 1.55, z * 2.05))
    for (const z of [-1, 1]) {
      add(new BoxGeometry(16.6, 1.3, 0.16), dark, s * 18.6, FLOOR + 0.65, z * 2.42)
      add(new BoxGeometry(12, 7.6, 0.14), dark, s * 21.2, FLOOR + 3.4, z * 2.5)
    }
    add(new BoxGeometry(9.5, 0.3, 5.1), dark, s * 22.5, FLOOR + 5.2, 0)
    // Portal at the back of the tunnel.
    add(new BoxGeometry(0.4, 4.6, 0.5), glowMat, s * 25.6, FLOOR + 2.3, 2.3)
    add(new BoxGeometry(0.4, 4.6, 0.5), glowMat, s * 25.6, FLOOR + 2.3, -2.3)
    add(new BoxGeometry(0.4, 0.5, 5.1), glowMat, s * 25.6, FLOOR + 4.6, 0)
    add(new BoxGeometry(0.2, 4.4, 4.4), new MeshBasicMaterial({ color: '#02030a' }), s * 26, FLOOR + 2.2, 0)
    const run = new Mesh(new PlaneGeometry(17, 3.6), new MeshStandardMaterial({ color: s < 0 ? '#3a0a10' : '#0a1640', roughness: 0.35 }))
    run.rotation.x = -Math.PI / 2
    run.position.set(s * 17, FLOOR + 0.02, 0)
    scene.add(run)
  }

  // --- Rig: truss, lamps, light rings, screens ---
  const RIG = 7.4
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4)
    const L = 2 * 5.6 * Math.tan(Math.PI / 8)
    for (const [dy, dr] of [[0, 0], [0.42, 0], [0.2, 0.34]]) add(new BoxGeometry(L + 0.2, 0.08, 0.08), steel, Math.sin(a) * (5.6 + dr), RIG + dy, Math.cos(a) * (5.6 + dr), a)
    for (let k = -2; k <= 2; k++) add(new BoxGeometry(0.05, 0.42, 0.05), steel, Math.sin(a) * 5.6 + Math.cos(a) * k * 1.05, RIG + 0.21, Math.cos(a) * 5.6 - Math.sin(a) * k * 1.05, a)
    const lamp = add(new CylinderGeometry(0.16, 0.24, 0.34, 10), dark, Math.sin(a) * 5.45, RIG - 0.24, Math.cos(a) * 5.45)
    lamp.lookAt(0, 0, 0)
    lamp.rotateX(-Math.PI / 2)
  }
  const ringR = new Mesh(new TorusGeometry(4.5, 0.07, 6, 72), neon(RED, 1.3))
  const ringB = new Mesh(new TorusGeometry(3.3, 0.07, 6, 60), neon(BLUE, 2.2))
  for (const r of [ringR, ringB]) {
    r.rotation.x = Math.PI / 2
    scene.add(r)
  }
  ringR.position.y = RIG + 0.6
  ringB.position.y = RIG + 1.1

  const screenCanvas = canvas(512, 256, () => {})
  const screenTex = texture(screenCanvas)
  const screenMat = new MeshBasicMaterial({ map: screenTex, toneMapped: false })
  const screenGeo = new PlaneGeometry(4.4, 2.2)
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2)
    const sc = new Mesh(screenGeo, screenMat)
    sc.position.set(Math.sin(a) * 2.35, RIG + 3, Math.cos(a) * 2.35)
    sc.rotation.set(0.16, a, 0, 'YXZ')
    scene.add(sc)
  }
  add(new BoxGeometry(4.5, 2.5, 4.5), dark, 0, RIG + 3.05, 0)
  // Two big screens above the tunnels as well.
  for (const s of [-1, 1]) {
    const sc = new Mesh(new PlaneGeometry(7, 3.5), screenMat)
    sc.position.set(s * 27.5, 9.6, 0)
    sc.rotation.y = -s * (Math.PI / 2)
    scene.add(sc)
    add(new BoxGeometry(0.2, 3.9, 7.4), dark, s * 27.75, 9.6, 0)
  }
  const baked = bake(statics)
  scene.add(baked)

  // Light beams: one instanced cone, swung by hand each frame.
  const beamGeo = new ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0)
  const beamMat = new MeshBasicMaterial({ transparent: true, opacity: 0.055, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })
  const BEAMS = 10
  const beams = new InstancedMesh(beamGeo, beamMat, BEAMS)
  beams.frustumCulled = false
  beams.renderOrder = 3
  const beamColors = [RED, '#ffffff', BLUE, '#ffe2b0', RED, BLUE, '#ffffff', BLUE, RED, '#ffe2b0']
  beamColors.forEach((c, i) => beams.setColorAt(i, new Color(c)))
  scene.add(beams)

  // --- Lights ---
  const hemi = new HemisphereLight('#d6dcf0', '#3a342f', 0.5)
  const key = new SpotLight('#fff1dc', 420, 26, 0.72, 0.55, 2)
  key.position.set(1.4, 9.6, 3.4)
  key.castShadow = true
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.02
  key.shadow.camera.near = 4
  key.shadow.camera.far = 16
  const front = new DirectionalLight('#dfe6ff', 0.75) // follows the camera, so faces are never black
  const rimR = new DirectionalLight('#ff5a4a', 0.75)
  const rimB = new DirectionalLight('#5a86ff', 0.85)
  rimR.position.set(-6, 3.2, -3)
  rimB.position.set(6, 3.2, -3)
  scene.add(hemi, key, key.target, front, front.target, rimR, rimB)

  const crowd = createCrowd(rows)
  for (const o of crowd.objects) scene.add(o)

  // --- Mood ---
  const MOODS = {
    title: { key: 260, hemi: 0.35, beam: 0.085, ring: 1, sweep: 1.7, front: 0.5 },
    menu: { key: 330, hemi: 0.5, beam: 0.022, ring: 1, sweep: 1.5, front: 0.85 },
    walkout: { key: 60, hemi: 0.4, beam: 0.09, ring: 0.6, sweep: 1.5, front: 1.0 },
    fight: { key: 320, hemi: 0.55, beam: 0.025, ring: 1, sweep: 0.8, front: 0.7 },
    ko: { key: 330, hemi: 0.3, beam: 0.03, ring: 0.5, sweep: 0.3, front: 0.8 },
    win: { key: 340, hemi: 0.55, beam: 0.09, ring: 1, sweep: 2, front: 1 },
  }
  let mood = { ...MOODS.title }
  let goal = MOODS.title
  let time = 0
  let beamsOn = true
  const m4 = new Matrix4(), quat = new Quaternion(), pos = new Vector3(), scale = new Vector3(), euler = new Euler(), dir = new Vector2()
  let screenKey = ''

  const api = {
    scene,
    crowdView: crowd,
    canvasMat,
    // level 0..1: a burst of excitement; base: how lively they stay
    crowd: (level) => crowd.excite(level),
    crowdBase: (v) => crowd.base(v),
    flashes: (v) => crowd.flash(v),
    // A body hits the fence at the direction x, z: that side gives way and rattles.
    rattle(x, z, power) {
      dir.set(x, z)
      const s = sides.reduce((a, b) => (b.dir.dot(dir) > a.dir.dot(dir) ? b : a))
      s.hit = power
      s.age = 0
    },
    mood(name) {
      goal = MOODS[name] ?? MOODS.fight
      beams.count = name === 'menu' ? 5 : BEAMS // faint there, but every one covers the whole picture
    },
    accent: null,
    // Rows of text on every screen in the hall. Redrawn only when it changes.
    screen(lines, colors = []) {
      const id = lines.join('|') + colors.join()
      if (id === screenKey) return
      screenKey = id
      const g = screenCanvas.getContext('2d')
      g.fillStyle = '#05070d'
      g.fillRect(0, 0, 512, 256)
      const grad = g.createLinearGradient(0, 0, 512, 0)
      grad.addColorStop(0, 'rgba(228,20,29,0.6)')
      grad.addColorStop(0.5, 'rgba(0,0,0,0)')
      grad.addColorStop(1, 'rgba(37,99,255,0.6)')
      g.fillStyle = grad
      g.fillRect(0, 0, 512, 256)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      lines.forEach((t, i) => {
        let px = Math.min(110, 210 / lines.length)
        g.font = font(px)
        const w = g.measureText(t).width
        if (w > 480) g.font = font((px *= 480 / w))
        g.fillStyle = colors[i] ?? '#ffffff'
        g.fillText(t, 256, 128 + (i - (lines.length - 1) / 2) * (215 / lines.length))
      })
      screenTex.needsUpdate = true
    },
    emblem() {
      screenKey = ''
      const g = screenCanvas.getContext('2d')
      g.fillStyle = '#05070d'
      g.fillRect(0, 0, 512, 256)
      drawEmblem(g, 256, 128, 105, '#ffffff', '#e4141d')
      screenTex.needsUpdate = true
    },
    setQuality(p) {
      crowd.setAmount(p.crowd ?? 1)
      beamsOn = (p.beams ?? 1) > 0
      beams.visible = beamsOn
      key.castShadow = p.shadows
      if (key.shadow.mapSize.x !== p.shadowMap) {
        key.shadow.mapSize.set(p.shadowMap, p.shadowMap)
        key.shadow.map?.dispose()
        key.shadow.map = null
      }
    },
    setViewport(h) {
      crowd.phoneMat.uniforms.px.value = h * 1.3
    },
    // arena light colour knob (Bloxity events)
    setLightColor(hex) {
      crowd.uniforms.sweep.value.set(hex || '#5a78ff')
      strip.material.color.set(hex || '#3b63ff')
    },
    update(dt, camera) {
      time += dt
      for (const k of Object.keys(mood)) mood[k] += (goal[k] - mood[k]) * (1 - Math.exp(-3 * dt))
      key.intensity = mood.key
      hemi.intensity = mood.hemi
      front.intensity = mood.front
      beamMat.opacity = mood.beam
      crowd.uniforms.level.value = mood.sweep
      ringR.rotation.z += dt * 0.2
      const bob = Math.sin(time * 0.8) * 0.12
      ringR.position.y = RIG + 0.6 + bob
      ringB.position.y = RIG + 1.1 - bob
      boards.offset.x = (time * 0.025) % 1
      crowd.update(dt)
      if (beamsOn) {
        for (let i = 0; i < BEAMS; i++) {
          const a = (i / BEAMS) * Math.PI * 2
          const out = i % 2 ? 5.4 : 8.5
          pos.set(Math.sin(a) * out, RIG + (i % 2 ? 0 : 2.2), Math.cos(a) * out)
          const s = time * (0.35 + (i % 3) * 0.12) + i * 1.7
          euler.set(Math.sin(s) * 0.55 + (i % 2 ? Math.cos(a) * 0.3 : 0), 0, Math.cos(s * 0.8) * 0.55 - (i % 2 ? Math.sin(a) * 0.3 : 0))
          scale.set(1.5, 11, 1.5)
          beams.setMatrixAt(i, m4.compose(pos, quat.setFromEuler(euler), scale))
        }
        beams.instanceMatrix.needsUpdate = true
      }
      // Lights that depend on where we look from.
      front.position.copy(camera.position).multiplyScalar(1).add(pos.set(0, 2.5, 0))
      const cr = Math.hypot(camera.position.x, camera.position.z)
      dir.set(camera.position.x / (cr || 1), camera.position.z / (cr || 1))
      // The cage parts between the camera and the fighters disappear; the rest stays.
      const outside = cr > APOTHEM - 1.4 && camera.position.y < 3.6
      for (const s of sides) {
        if (s.hit > 0) {
          s.age += dt
          const k = s.hit * Math.exp(-s.age * 5.5)
          s.fence.position.z = Math.cos(s.age * 34) * 0.2 * k
          s.railMesh.position.z = Math.cos(s.age * 34) * 0.05 * k
          if (k < 0.01) s.hit = s.fence.position.z = s.railMesh.position.z = 0
        }
        const hide = outside && s.dir.dot(dir) > 0.55
        s.fence.visible = !hide
        s.railMesh.visible = !hide
        s.postMesh.visible = !(outside && s.postDir.dot(dir) > 0.62)
      }
      // Rim lights come from behind the fighters.
      rimR.position.set(-6 * Math.abs(dir.y) - dir.x * 4, 3.4, -dir.y * 5 + dir.x * 2)
      rimB.position.set(6 * Math.abs(dir.y) - dir.x * 4, 3.4, -dir.y * 5 - dir.x * 2)
    },
  }
  api.emblem()
  return api
}
export { FLOOR, RED, BLUE }
