import { BoxGeometry, CanvasTexture, Mesh, SkinnedMesh, MeshStandardMaterial, NearestFilter, NearestMipmapLinearFilter, SRGBColorSpace } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loadBaseCharacter } from '../avatar/character.js'
import { applyProportions } from '../avatar/loader.js'
import { mulberry32 } from '../textures.js'

// Looks for the bot fighters and the referee: original 64x64 pixel skins painted for the shared
// rig, simple hair, and body proportions. Colours of gloves and shorts are part of each look.
//
// UV layout of player.glb (pixels): [x0, y0, x1, y1] per face of each box.
const UV = {
  head: { front: [1, 20, 9, 28], left: [21, 20, 29, 28], right: [11, 20, 19, 28], back: [1, 4, 9, 12], top: [1, 12, 9, 20], bottom: [1, 28, 9, 36] },
  torso: { front: [39, 29, 53, 41], left: [53, 29, 61, 41], right: [31, 29, 39, 41], back: [17, 29, 31, 41], top: [39, 21, 53, 29], bottom: [39, 41, 53, 49] },
  armL: { front: [30, 7, 36, 19], left: [10, 7, 17, 19], right: [23, 7, 30, 19], back: [17, 7, 23, 19], top: [30, 0, 36, 7], bottom: [30, 19, 36, 26] },
  armR: { front: [57, 8, 63, 20], left: [37, 8, 44, 20], right: [50, 8, 57, 20], back: [44, 8, 50, 20], top: [57, 1, 63, 8], bottom: [57, 20, 63, 27] },
  legL: { front: [3, 38, 10, 50], left: [7, 51, 15, 63], right: [22, 51, 30, 63], back: [15, 51, 22, 63], top: [21, 42, 28, 50], bottom: [12, 42, 19, 50] },
  legR: { front: [55, 51, 62, 63], left: [32, 51, 40, 63], right: [47, 51, 55, 63], back: [40, 51, 47, 63], top: [55, 43, 62, 51], bottom: [30, 42, 37, 50] },
}
const SCALE = 4 // texture pixels per layout pixel
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))))
  return `rgb(${c})`
}

function paintSkin(L) {
  const c = document.createElement('canvas')
  c.width = c.height = 64 * SCALE
  const g = c.getContext('2d')
  g.scale(SCALE, SCALE)
  const rand = mulberry32(L.seed ?? 5)
  const face = (part, side, color, k = 1) => {
    const [x0, y0, x1, y1] = UV[part][side]
    g.fillStyle = shade(color, k)
    g.fillRect(x0 - 0.5, y0 - 0.5, x1 - x0 + 1, y1 - y0 + 1)
    // Soft mottling, so big flat boxes do not look like plastic.
    for (let i = 0; i < 26; i++) {
      g.fillStyle = shade(color, k * (0.93 + rand() * 0.12))
      g.fillRect(x0 + rand() * (x1 - x0 - 1), y0 + rand() * (y1 - y0 - 1), 1 + rand(), 1 + rand())
    }
  }
  const px = (part, side, x, y, w, h, color, k = 1) => {
    const [x0, y0] = UV[part][side]
    g.fillStyle = shade(color, k)
    g.fillRect(x0 + x, y0 + y, w, h)
  }
  const S = L.skin
  const sides = { front: 1, left: 0.93, right: 0.93, back: 0.95, top: 1.05, bottom: 0.8 }
  for (const part of Object.keys(UV)) for (const [s, k] of Object.entries(sides)) face(part, s, S, k)

  // Face (8 x 8).
  const f = (x, y, w, h, col, k) => px('head', 'front', x, y, w, h, col, k)
  f(1.2, 3, 2, 1.5, '#ffffff')
  f(4.8, 3, 2, 1.5, '#ffffff')
  f(2.1, 3, 1.1, 1.5, L.eyes ?? '#3a2a1c')
  f(4.8, 3, 1.1, 1.5, L.eyes ?? '#3a2a1c')
  const brow = L.brow ?? L.hair ?? '#2a1c12'
  f(1, 2.2, 2.4, 0.6, brow)
  f(4.6, 2.2, 2.4, 0.6, brow)
  f(3.4, 4.2, 1.2, 1.2, S, 0.86)
  f(2.6, 6, 2.8, 0.55, '#7a3030')
  if (L.beard) {
    f(0, 5.6, 1.4, 2.4, L.hair)
    f(6.6, 5.6, 1.4, 2.4, L.hair)
    f(1.2, 6.8, 5.6, 1.2, L.hair)
    if (L.beard === 'full') f(2.1, 5.4, 3.8, 0.5, L.hair)
    for (const s of ['left', 'right']) px('head', s, s === 'left' ? 0 : 5, 5, 3, 3, L.hair)
  }
  if (L.scar) f(5.6, 1.6, 0.4, 3.4, '#b56a5c')
  if (L.paint) {
    f(0.6, 4.7, 2.6, 0.6, L.paint)
    f(4.8, 4.7, 2.6, 0.6, L.paint)
  }
  if (L.hair && L.cut !== 'bald') {
    for (const s of ['left', 'right', 'back']) px('head', s, 0, 0, 8, s === 'back' ? 5 : 2.6, L.hair)
    px('head', 'top', 0, 0, 8, 8, L.hair)
    f(0, 0, 8, 1.2, L.hair)
  }

  if (L.shirt) {
    for (const s of Object.keys(sides)) {
      face('torso', s, L.shirt, sides[s])
      for (const a of ['armL', 'armR']) if (s !== 'bottom') {
        const [x0, y0, x1] = UV[a][s]
        g.fillStyle = shade(L.shirt, sides[s])
        g.fillRect(x0 - 0.5, y0 - 0.5, x1 - x0 + 1, s === 'top' ? 8 : 5)
      }
    }
    if (L.stripes) for (const s of ['front', 'back']) for (let i = 0; i < 4; i++) px('torso', s, 1 + i * 3.4, 0, 1.6, 12, L.stripes)
  } else {
    // Chest, abs and back, in darker and lighter skin.
    const t = (x, y, w, h, k) => px('torso', 'front', x, y, w, h, S, k)
    t(1, 3.6, 5.4, 0.6, 0.8)
    t(7.6, 3.6, 5.4, 0.6, 0.8)
    t(6.7, 0.6, 0.6, 9.4, 0.84)
    t(1.4, 1, 4.4, 1.4, 1.08)
    t(8.2, 1, 4.4, 1.4, 1.08)
    for (const y of [5.6, 7.4, 9.2]) t(3.8, y, 6.4, 0.45, 0.85)
    px('torso', 'back', 6.7, 0.5, 0.6, 10, S, 0.82)
    px('torso', 'back', 1.5, 3.4, 4.4, 0.5, S, 0.86)
    px('torso', 'back', 8.1, 3.4, 4.4, 0.5, S, 0.86)
  }
  if (L.tattoo) {
    const T = L.tattoo
    for (let y = 1; y < 8; y += 1.6) for (const s of ['front', 'left', 'back']) px('armL', s, (y * 0.7) % 3, y, 3, 0.8, T)
    if (!L.shirt) for (const [x, y, w, h] of [[8.6, 1.4, 3, 0.7], [9.7, 0.6, 0.8, 2.6], [8.9, 2.6, 2.4, 0.5]]) px('torso', 'front', x, y, w, h, T)
  }
  // Lower legs: ankle wraps or trousers and shoes.
  for (const a of ['legL', 'legR']) for (const s of ['front', 'left', 'right', 'back']) {
    const [x0, y0, x1] = UV[a][s]
    if (L.trousers) {
      g.fillStyle = shade(L.trousers, sides[s])
      g.fillRect(x0 - 0.5, y0 - 0.5, x1 - x0 + 1, 10.5)
      g.fillStyle = '#15161a'
      g.fillRect(x0 - 0.5, y0 + 10, x1 - x0 + 1, 2.5)
    } else {
      g.fillStyle = L.wraps ?? '#e9e7e0'
      g.fillRect(x0 - 0.5, y0 + 9.6, x1 - x0 + 1, 1.3)
    }
  }
  const tex = new CanvasTexture(c)
  tex.flipY = false
  tex.userData.shared = true
  tex.colorSpace = SRGBColorSpace
  tex.magFilter = NearestFilter
  tex.minFilter = NearestMipmapLinearFilter
  return tex
}

const HAIR = {
  mohawk: [[0.34, 0.7, 1.7, 0, 1.85, -0.05]],
  flat: [[1.66, 0.42, 1.66, 0, 1.78, 0]],
  bun: [[1.66, 0.2, 1.66, 0, 1.66, 0], [0.7, 0.62, 0.7, 0, 2.0, -0.35]],
  pony: [[1.66, 0.22, 1.66, 0, 1.66, 0], [0.5, 1.5, 0.42, 0, 0.95, -1.0]],
  afro: [[2.15, 1.25, 2.1, 0, 1.75, -0.12]],
  long: [[1.72, 0.26, 1.72, 0, 1.68, 0], [1.72, 1.9, 0.3, 0, 0.75, -0.88]],
  quiff: [[1.62, 0.34, 1.4, 0, 1.74, -0.1], [1.5, 0.4, 0.5, 0, 1.92, 0.62]],
}

const LOOKS = {
  pip: { skin: '#f0c49c', hair: '#c98a3c', cut: 'flat', eyes: '#3c78b4', gloves: '#49b86a', shorts: '#2c6e46', trim: '#f4f1e2', body: { height: 0.92, torsoScaleX: 0.88 } },
  dov: { skin: '#d9a679', hair: '#5a3a22', cut: 'quiff', beard: 'chin', gloves: '#c78442', shorts: '#6b4426', trim: '#f1ddb8', body: { height: 0.95, torsoScaleX: 0.92 } },
  rosa: { skin: '#c98d62', hair: '#1c1216', cut: 'bun', eyes: '#2e6b4a', gloves: '#e65a8d', shorts: '#7f1f49', trim: '#ffd9e6', body: { height: 0.92, torsoScaleX: 0.86, shoulderWidth: 0.92 } },
  benji: { skin: '#7a4a2c', hair: '#15100d', cut: 'afro', gloves: '#ff7a1f', shorts: '#a83208', trim: '#ffe06a', body: { height: 0.96 } },
  mika: { skin: '#edc39a', hair: '#101014', cut: 'pony', gloves: '#d7f05a', shorts: '#1f2126', trim: '#d7f05a', body: { height: 0.95, torsoScaleX: 0.9 } },
  gus: { skin: '#e9b48e', hair: '#8c8c8c', cut: 'bald', beard: 'full', gloves: '#8a5a34', shorts: '#4a4f3a', trim: '#d8c48a', body: { height: 0.98, torsoScaleX: 1.14 } },
  ines: { skin: '#dba27c', hair: '#8e2f1d', cut: 'long', eyes: '#3f7d50', gloves: '#19b3a6', shorts: '#0c5f61', trim: '#e6fffb', body: { height: 0.98, torsoScaleX: 0.9 } },
  tobi: { skin: '#5f3a24', hair: '#f2d15a', cut: 'mohawk', gloves: '#ffd21f', shorts: '#1c3f8f', trim: '#ffd21f', tattoo: '#2a1a12', body: { height: 1.02 } },
  sable: { skin: '#8f5d3c', hair: '#0e0c10', cut: 'flat', paint: '#0e0c10', gloves: '#3a3a44', shorts: '#17171d', trim: '#9a7bff', body: { height: 0.99 } },
  ivo: { skin: '#f0c8a6', hair: '#d8a13a', cut: 'flat', beard: 'full', gloves: '#ff9d1c', shorts: '#2b2f38', trim: '#ff9d1c', tattoo: '#32506e', body: { height: 1.02, torsoScaleX: 1.08 } },
  rufus: { skin: '#e2a57d', hair: '#9b3a16', cut: 'long', beard: 'full', gloves: '#7c3b24', shorts: '#3c5a2b', trim: '#e2c48e', body: { height: 1.04, torsoScaleX: 1.16 } },
  nadia: { skin: '#f3cfb0', hair: '#4fc3ff', cut: 'pony', eyes: '#2a7fd0', gloves: '#4fc3ff', shorts: '#20335e', trim: '#ffffff', body: { height: 1.0, torsoScaleX: 0.92 } },
  cade: { skin: '#bd8156', hair: '#1b120d', cut: 'quiff', scar: true, gloves: '#e23c2c', shorts: '#f0ece0', trim: '#e23c2c', tattoo: '#24344a', body: { height: 1.03, torsoScaleX: 1.05 } },
  osei: { skin: '#4f2f1d', hair: '#b9b9b9', cut: 'flat', beard: 'chin', gloves: '#e8e2cf', shorts: '#4d1d2a', trim: '#e6c766', body: { height: 1.05, armLength: 1.05 } },
  lena: { skin: '#f6dcc6', hair: '#f4f4f8', cut: 'bun', eyes: '#58a8ff', paint: '#8fd6ff', gloves: '#bfe9ff', shorts: '#33507f', trim: '#e8f8ff', body: { height: 1.02, torsoScaleX: 0.95 } },
  bruno: { skin: '#d99a70', hair: '#241812', cut: 'bald', beard: 'full', gloves: '#d9a11c', shorts: '#8a1a1a', trim: '#d9a11c', body: { height: 1.08, torsoScaleX: 1.24, shoulderWidth: 1.1 } },
  jaxon: { skin: '#9c6842', hair: '#2f8f8a', cut: 'mohawk', gloves: '#1d8f8a', shorts: '#0d3a4d', trim: '#7ff0e4', tattoo: '#0f3b40', body: { height: 1.1, torsoScaleX: 1.12 } },
  viktor: { skin: '#e8c3a8', hair: '#c9c9c9', cut: 'flat', beard: 'full', scar: true, gloves: '#6e737d', shorts: '#2a2c33', trim: '#b9c0cc', body: { height: 1.07, torsoScaleX: 1.16 } },
  amara: { skin: '#5b3420', hair: '#d43a78', cut: 'afro', eyes: '#c98a2a', gloves: '#d43a78', shorts: '#2b1038', trim: '#ffb43c', body: { height: 1.06, torsoScaleX: 1.08 } },
  magnus: { skin: '#dfae8a', hair: '#0f0e10', cut: 'long', beard: 'full', scar: true, eyes: '#c22020', gloves: '#111116', shorts: '#111116', trim: '#ffcf4a', tattoo: '#571414', body: { height: 1.14, torsoScaleX: 1.22, shoulderWidth: 1.12 } },
  referee: { skin: '#caa07c', hair: '#4a4a4e', cut: 'flat', shirt: '#f1f1f1', stripes: '#141418', trousers: '#17181d', body: { height: 0.97 } },
  // Used for the player when there is no Bloxity avatar to wear.
  rookie: { skin: '#e3b08a', hair: '#3a2618', cut: 'quiff', eyes: '#2f6fb0', shirt: '#2f3a52', trousers: '#23262f', body: {} },
}
// Rookie Cup opponents ('rookie-<n>'): every number is its own person, always the same one.
const PEOPLE = {
  skin: ['#f3cfb0', '#e9b48e', '#dba27c', '#c98d62', '#a56d45', '#7a4a2c', '#5b3420'],
  hair: ['#15100d', '#3a2618', '#6b4426', '#c98a3c', '#f2d15a', '#9b3a16', '#4fc3ff', '#d43a78', '#5fbf6a', '#e8e8f0'],
  cut: ['flat', 'quiff', 'bun', 'pony', 'afro', 'long', 'mohawk', 'bald'],
  eyes: ['#3a2a1c', '#2f6fb0', '#3f7d50', '#7a5a2a'],
  shirt: ['#2f3a52', '#b8323a', '#2f7d5a', '#e0a92e', '#6a4bb0', '#e9e7e0', '#23262f', '#d9669a'],
  gloves: ['#1fa3e0', '#7a35b8', '#ff7a1f', '#2fb36a', '#e65a8d', '#ffd21f', '#3a3a44', '#19b3a6'],
  shorts: [['#1b2f66', '#dfe7ff'], ['#17171d', '#ff7a1f'], ['#3d5b2c', '#e8e2b0'], ['#5a2a9c', '#ff9ae6'], ['#0c5f61', '#e6fffb'], ['#6b4426', '#f1ddb8'], ['#e9e7e0', '#1fa3e0']],
}
function person(n) {
  const rand = mulberry32(n * 7919 + 11)
  const pick = (list) => list[Math.floor(rand() * list.length)]
  const [shorts, trim] = pick(PEOPLE.shorts)
  const look = { seed: n + 20, skin: pick(PEOPLE.skin), hair: pick(PEOPLE.hair), cut: pick(PEOPLE.cut), eyes: pick(PEOPLE.eyes), gloves: pick(PEOPLE.gloves), shorts, trim, body: { height: 0.94 + rand() * 0.12, torsoScaleX: 0.9 + rand() * 0.2 } }
  if (rand() < 0.65) look.shirt = pick(PEOPLE.shirt)
  return look
}
export function lookOf(id) {
  const n = /^rookie-(\d+)$/.exec(id)?.[1]
  if (n) LOOKS[id] ??= person(Number(n))
  return LOOKS[id] ?? LOOKS.rookie
}
export const gearOf = (id) => {
  const l = lookOf(id)
  return { gloves: l.gloves, shorts: l.shorts, trim: l.trim, wraps: l.wraps ?? '#f2f0ea' }
}

// The rig ships as six meshes on one skeleton: painted characters need only one draw call.
let body = null
function mergeBody(root, material) {
  const parts = []
  root.traverse((o) => o.isSkinnedMesh && parts.push(o))
  if (!parts.length) return
  const skeleton = parts[0].skeleton
  if (parts.some((p) => p.skeleton.bones.length !== skeleton.bones.length || p.skeleton.bones.some((b, i) => b !== skeleton.bones[i]))) {
    for (const p of parts) p.material = material
    return
  }
  body ??= mergeGeometries(parts.map((p) => p.geometry))
  const mesh = new SkinnedMesh(body, material)
  mesh.castShadow = true
  mesh.frustumCulled = false
  parts[0].parent.add(mesh)
  mesh.bind(skeleton, parts[0].bindMatrix)
  for (const p of parts) p.removeFromParent()
}

const skins = new Map()
const boxes = new Map()
// A character on the shared rig wearing a painted look, in its bind pose.
export async function buildCastMember(id) {
  const L = lookOf(id)
  const root = await loadBaseCharacter()
  let skin = skins.get(id)
  if (!skin) skins.set(id, (skin = paintSkin(L)))
  const mat = new MeshStandardMaterial({ map: skin, roughness: 0.62 })
  mergeBody(root, mat)
  const neck = root.nodes.Neck1
  if (neck && HAIR[L.cut]) {
    const hair = new MeshStandardMaterial({ color: L.hair, roughness: 0.85 })
    for (const [w, h, d, x, y, z] of HAIR[L.cut]) {
      const key = `${w},${h},${d}`
      if (!boxes.has(key)) boxes.set(key, new BoxGeometry(w, h, d))
      const m = new Mesh(boxes.get(key), hair)
      m.position.set(x, y, z)
      m.castShadow = true
      neck.add(m)
    }
  }
  applyProportions(root, L.body)
  return root
}
