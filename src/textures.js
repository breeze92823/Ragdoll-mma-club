// Procedural texture painters. Everything is drawn into canvases once at load,
// so the game ships no image files. Each painter returns tileable canvases:
// a colour map plus whatever data maps it needs (height -> bump or a derived
// tangent-space normal map, roughness). Same seed = same look every load.
import { CanvasTexture, DataTexture, NearestFilter, RedFormat, RepeatWrapping, SRGBColorSpace } from 'three'

// Deterministic PRNG.
export function mulberry32(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  return c
}

// --- Tileable noise -------------------------------------------------------------
// Value noise on a periodic lattice: the last cell wraps to the first, so the
// result tiles seamlessly. fbm stacks octaves at doubling frequency.
function periodicNoise(size, cells, rand) {
  const lattice = new Float32Array(cells * cells)
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand()
  const out = new Float32Array(size * size)
  const s = (t) => t * t * (3 - 2 * t)
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells
    const y0 = Math.floor(fy)
    const ty = s(fy - y0)
    const y1 = (y0 + 1) % cells
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells
      const x0 = Math.floor(fx)
      const tx = s(fx - x0)
      const x1 = (x0 + 1) % cells
      const a = lattice[y0 * cells + x0]
      const b = lattice[y0 * cells + x1]
      const c = lattice[y1 * cells + x0]
      const d = lattice[y1 * cells + x1]
      out[y * size + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
    }
  }
  return out
}

export function fbm(size, baseCells, octaves, seed) {
  const rand = mulberry32(seed)
  const out = new Float32Array(size * size)
  let amp = 0.5
  let total = 0
  for (let o = 0; o < octaves; o++) {
    const layer = periodicNoise(size, baseCells << o, rand)
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp
    total += amp
    amp *= 0.5
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
  return out
}

// --- Height -> normal ----------------------------------------------------------
// Sobel over a wrapped height field into an OpenGL-convention tangent-space
// normal map (what three.js expects). `strength` scales the slopes.
export function heightToNormal(heights, size, strength = 2) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  const h = (x, y) => heights[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y - 1) + 2 * h(x + 1, y) + h(x + 1, y + 1) - h(x - 1, y - 1) - 2 * h(x - 1, y) - h(x - 1, y + 1)) * strength
      const dy = (h(x - 1, y + 1) + 2 * h(x, y + 1) + h(x + 1, y + 1) - h(x - 1, y - 1) - 2 * h(x, y - 1) - h(x + 1, y - 1)) * strength
      // Canvas y runs down while texture v runs up, hence +dy for the green channel.
      let nx = -dx
      let ny = dy
      let nz = 1
      const len = Math.hypot(nx, ny, nz)
      nx /= len
      ny /= len
      nz /= len
      const i = (y * size + x) * 4
      img.data[i] = (nx * 0.5 + 0.5) * 255
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

// Greyscale canvas from a 0..1 field (bump / roughness maps).
function fieldCanvas(field, size, map = (v) => v) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  for (let i = 0; i < field.length; i++) {
    const v = Math.max(0, Math.min(255, map(field[i]) * 255))
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return c
}

// Wraps a canvas as a repeating texture. Colour maps are sRGB; data maps stay linear.
export function toTexture(c, { repeat = 1, srgb = false, anisotropy = 8 } = {}) {
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = anisotropy
  if (srgb) t.colorSpace = SRGBColorSpace
  return t
}

// --- Painters ----------------------------------------------------------------

// Wood planks running along U: per-plank tint, wavy grain, dark seams.
export function paintPlanks(size = 512, planks = 6, seed = 9) {
  const rand = mulberry32(seed)
  const warp = fbm(size, 4, 3, seed + 1)
  const plankH = size / planks
  const offsets = Array.from({ length: planks }, () => rand() * 40)
  const tints = Array.from({ length: planks }, () => 0.8 + rand() * 0.25)
  const heights = new Float32Array(size * size)
  const color = canvas(size)
  const ctx = color.getContext('2d')
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / plankH)
    const ly = y - row * plankH
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const seam = ly < 2 || ly > plankH - 2
      const grain = 0.5 + 0.5 * Math.sin((y + warp[i] * 30) * 0.9 + offsets[row] + Math.sin(x * 0.02 + row) * 2)
      const shade = seam ? 0.35 : tints[row] * (0.78 + grain * 0.22)
      heights[i] = seam ? 0 : 0.7 + grain * 0.08
      img.data[i * 4] = 168 * shade
      img.data[i * 4 + 1] = 112 * shade
      img.data[i * 4 + 2] = 66 * shade
      img.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return { color, normal: heightToNormal(heights, size, 1.5) }
}

// 3-step gradient for MeshToonMaterial (hard cel bands).
export function toonGradient() {
  const t = new DataTexture(new Uint8Array([70, 160, 255]), 3, 1, RedFormat)
  t.minFilter = t.magFilter = NearestFilter
  t.needsUpdate = true
  return t
}

// Brushed metal: horizontal streaks as a roughness map.
export function paintBrushed(size = 256) {
  const rand = mulberry32(55)
  const field = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    let v = rand()
    for (let x = 0; x < size; x++) {
      v += (rand() - 0.5) * 0.08
      v = Math.max(0, Math.min(1, v))
      field[y * size + x] = 0.25 + v * 0.35
    }
  }
  return fieldCanvas(field, size)
}

// Vertical 0..1 alpha ramp (glow curtains, light beams): opaque at the bottom.
export function paintFade(color = '#ffffff', h = 128) {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = h
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, h, 0, 0)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, h)
  return c
}

// Outlined game-sign text on a transparent canvas, sized to fit. `draw` can be
// called again once the web font has loaded (the canvas is repainted in place).
// '\n' splits lines; `colors` gives each line its own colour (else `color`).
export function paintText(text, { color = '#ffffff', colors = null, outline = '#0b1a3a', font = 'italic 800 96px "Barlow Condensed", "Arial Narrow", Impact, sans-serif', pad = 24, bg = null, outlineWidth = 14 } = {}) {
  const c = document.createElement('canvas')
  const lines = String(text).split('\n')
  const draw = () => {
    const ctx = c.getContext('2d')
    ctx.font = font
    const width = Math.max(...lines.map((l) => ctx.measureText(l).width))
    const px = parseInt(font.match(/(\d+)px/)[1], 10)
    const lineH = px * 1.2
    c.width = Math.ceil(width + pad * 2)
    c.height = Math.ceil(lineH * lines.length + px * 0.1 + pad * 2)
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (bg) {
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, c.width, c.height)
    }
    ctx.lineJoin = 'round'
    lines.forEach((line, i) => {
      const y = pad + lineH * (i + 0.5) + px * 0.05
      if (outline) {
        ctx.lineWidth = outlineWidth
        ctx.strokeStyle = outline
        ctx.strokeText(line, c.width / 2, y)
      }
      ctx.fillStyle = colors?.[i] ?? color
      ctx.fillText(line, c.width / 2, y)
    })
  }
  draw()
  return { canvas: c, draw }
}

// Particle sprites (white, tinted in the shader). Soft dot: a radial falloff.
export function paintSoftDot(size = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return c
}

// Comic impact star: uneven spikes round a small hot core.
export function paintImpact(size = 256, spikes = 13, seed = 21) {
  const rand = mulberry32(seed)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const m = size / 2
  const g = ctx.createRadialGradient(m, m, 0, m, m, m)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.9)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  for (let i = 0; i < spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2
    const r = i % 2 ? m * (0.14 + rand() * 0.05) : m * (0.55 + rand() * 0.45)
    ctx.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  return c
}

// Sparkle: a four-point star with a bright core.
export function paintSparkle(size = 64) {
  const c = paintSoftDot(size)
  const ctx = c.getContext('2d')
  const m = size / 2
  ctx.globalCompositeOperation = 'lighter'
  for (const [w, h] of [[size * 0.07, size * 0.5], [size * 0.5, size * 0.07]]) {
    const g = ctx.createRadialGradient(m, m, 0, m, m, Math.max(w, h))
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(m, m, w, h, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  return c
}
