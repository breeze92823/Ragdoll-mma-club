// The one Web Audio manager. Every sound and music loop is synthesised here (no audio files).
//
//   music ─┐
//   crowd ─┼─ world bus (low-pass for the muffled knockout) ─┐
//   hits  ─┘                                                 ├─ master ─ limiter ─ speakers
//   voice, ui, heartbeat ────────────────────────────────────┘
//
// Nothing plays before the first tap (`unlock`), and `setPaused` silences everything while the tab
// is hidden or an ad plays. The announcer uses the browser's own speech voice where there is one.
const RATE = 22050
const TAU = Math.PI * 2
const MAX_VOICES = 22
const clamp01 = (v) => Math.max(0, Math.min(1, v))

let ctx = null
let master = null
let limiterNode = null
let world = null // low-pass filter in front of music, crowd and hits
const groups = {}
const volumes = { master: 0.8, music: 0.8 }
const LEVELS = { music: 0.42, crowd: 0.5, hits: 0.95, voice: 0.9, ui: 0.5 }
const pauses = new Set() // reasons the game is silent right now
const buffers = new Map()
const channels = [] // reused gain + pan pairs
const lastPlayed = new Map()

// --- Synthesis helpers -------------------------------------------------------------------
let seed = 1
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
function render(seconds, fn) {
  const n = Math.floor(seconds * RATE)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = fn(i / RATE, i)
  return out
}
function lowpass(x, hz) {
  const k = 1 - Math.exp((-TAU * hz) / RATE)
  let y = 0
  for (let i = 0; i < x.length; i++) x[i] = y += (x[i] - y) * k
  return x
}
function highpass(x, hz) {
  const k = 1 - Math.exp((-TAU * hz) / RATE)
  let y = 0
  for (let i = 0; i < x.length; i++) {
    y += (x[i] - y) * k
    x[i] -= y
  }
  return x
}
function resonate(x, hz, q, gain = 1) {
  const w = (TAU * hz) / RATE
  const a = Math.sin(w) / (2 * q)
  const b0 = a / (1 + a)
  const a1 = (-2 * Math.cos(w)) / (1 + a)
  const a2 = (1 - a) / (1 + a)
  const out = new Float32Array(x.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const y = b0 * (x[i] - x2) - a1 * y1 - a2 * y2
    x2 = x1
    x1 = x[i]
    y2 = y1
    y1 = y
    out[i] = y * gain
  }
  return out
}
function mix(...parts) {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)))
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] += p[i]
  return out
}
function normalise(x, peak = 0.9) {
  let m = 1e-6
  for (const v of x) m = Math.max(m, Math.abs(v))
  for (let i = 0; i < x.length; i++) x[i] *= peak / m
  return x
}
// A falling thump: pitch slides from f0 to f1.
const thump = (len, f0, f1, decay, gain = 1) => {
  let p = 0
  return render(len, (t) => {
    p += (f1 + (f0 - f1) * Math.exp(-t * 28)) / RATE
    return Math.sin(p * TAU) * Math.exp(-t * decay) * gain
  })
}
const noise = (len, decay, gain = 1) => render(len, (t) => rnd() * Math.exp(-t * decay) * gain)
const tone = (len, hz, decay, gain = 1) => render(len, (t) => Math.sin(t * hz * TAU) * Math.exp(-t * decay) * gain)

// Many voices singing one open vowel: a cheer (rising), a gasp (falling) or the resting murmur.
function voices(len, count, base, bend, env, formants = [[700, 6], [1150, 8], [2500, 9]]) {
  const src = new Float32Array(Math.floor(len * RATE))
  for (let v = 0; v < count; v++) {
    const f = base * (0.7 + 0.75 * Math.abs(rnd()))
    const start = Math.abs(rnd()) * 0.25
    const vib = 4 + 2 * Math.abs(rnd())
    let p = Math.abs(rnd())
    for (let i = Math.floor(start * RATE); i < src.length; i++) {
      const t = i / RATE
      p += (f * (1 + bend * (t / len)) * (1 + 0.02 * Math.sin(t * vib * TAU + v))) / RATE
      src[i] += ((p % 1) * 2 - 1) / count
    }
  }
  for (let i = 0; i < src.length; i++) src[i] += rnd() * 0.09
  const out = mix(...formants.map(([hz, q], i) => resonate(src, hz, q, 1 / (1 + i * 0.7))))
  for (let i = 0; i < out.length; i++) out[i] *= env(i / out.length)
  return normalise(out)
}
const swell = (a, r) => (u) => clamp01(u / a) * Math.pow(clamp01((1 - u) / r), 1.4)
// Loops without a click: the tail is folded over the head.
function loopable(x, fade = 0.25) {
  const n = Math.floor(fade * RATE)
  const out = x.slice(0, x.length - n)
  for (let i = 0; i < n; i++) out[i] = out[i] * (i / n) + x[x.length - n + i] * (1 - i / n)
  return out
}

// A hit in three layers: the crack of the glove, the thud of the body and a bass drop underneath.
const crack = (hz, gain) => highpass(noise(0.03, 170, gain), hz)
const thud = (len, decay, hz, gain) => lowpass(noise(len, decay, gain), hz)

// name -> [group, gain, pitch variation, maker]
const SOUNDS = {
  swish: ['hits', 0.28, 0.12, () => normalise(resonate(render(0.16, (t) => rnd() * Math.sin((t / 0.16) * Math.PI) ** 2), 1500, 1.2))],
  swishHeavy: ['hits', 0.42, 0.1, () => normalise(resonate(render(0.27, (t) => rnd() * Math.sin((t / 0.27) * Math.PI) ** 2), 700, 1.1))],
  gloveLight: ['hits', 0.66, 0.05, () => normalise(mix(crack(2600, 1.1), thud(0.08, 55, 2400, 0.9), thump(0.13, 300, 125, 30, 0.8)))],
  gloveHeavy: ['hits', 0.95, 0.05, () => normalise(mix(crack(1900, 1.3), thud(0.16, 30, 1500, 1.1), thump(0.34, 230, 52, 11, 1.4)))],
  kick: ['hits', 0.98, 0.05, () => normalise(mix(crack(1300, 1.5), thud(0.2, 26, 1000, 1.2), thump(0.4, 190, 42, 9.5, 1.4)))],
  bass: ['hits', 0.9, 0.04, () => normalise(mix(thump(0.6, 120, 34, 7, 1.3), thud(0.12, 40, 320, 0.7)))],
  dodge: ['hits', 0.34, 0.1, () => normalise(resonate(render(0.2, (t) => rnd() * Math.sin((t / 0.2) * Math.PI) ** 3), 2300, 0.9))],
  charge: ['hits', 0.4, 0.03, () => normalise(render(0.45, (t) => Math.sin(TAU * (130 * t + 260 * t * t)) * Math.min(1, t * 9) * Math.min(1, (0.45 - t) * 12) * (0.7 + 0.3 * Math.sin(t * 190))))],
  cage: ['hits', 0.9, 0.06, () => normalise(mix(thud(0.3, 14, 700, 1), thump(0.4, 120, 45, 9, 1.1), ...[1370, 2130, 2890, 3710].map((h, i) => tone(0.7, h, 7 + i * 2, 0.16)), highpass(noise(0.45, 9, 0.35), 2600)))],
  rage: ['hits', 1, 0.02, () => normalise(mix(thump(1, 90, 34, 3.4, 1.3), render(0.9, (t) => ((t * 82) % 1 - 0.5) * Math.exp(-t * 3.4) * Math.min(1, t * 30)), highpass(noise(0.4, 9, 0.5), 1500)))],
  rageReady: ['ui', 0.6, 0, () => normalise(mix(tone(0.7, 196, 5), tone(0.7, 294, 5, 0.8), render(0.7, (t) => (t < 0.12 ? 0 : Math.sin(t * 392 * TAU) * Math.exp(-(t - 0.12) * 5)))))],
  body: ['hits', 0.75, 0.1, () => normalise(mix(lowpass(noise(0.18, 26, 0.7), 700), thump(0.28, 130, 45, 13)))],
  counter: ['hits', 0.75, 0.05, () => normalise(mix(highpass(noise(0.05, 90, 1.4), 2000), tone(0.4, 330, 9, 0.35), tone(0.4, 495, 10, 0.25), thump(0.35, 240, 40, 10)))],
  block: ['hits', 0.6, 0.1, () => normalise(mix(lowpass(noise(0.1, 45), 850), thump(0.13, 150, 95, 28)))],
  perfect: ['hits', 0.7, 0.03, () => normalise(mix(tone(0.7, 1568, 6), tone(0.7, 2349, 8, 0.6), tone(0.7, 3136, 11, 0.4), highpass(noise(0.03, 120), 3000)))],
  guardBreak: ['hits', 0.85, 0.05, () => normalise(mix(resonate(noise(0.4, 14), 1900, 3, 2), thump(0.35, 320, 50, 11)))],
  slam: ['hits', 1, 0.06, () => normalise(mix(lowpass(noise(0.35, 13), 480), thump(0.5, 110, 32, 7, 1.4)))],
  knockout: ['hits', 1, 0, () => normalise(mix(lowpass(noise(0.5, 9), 1400), thump(1.1, 230, 28, 3.6, 1.5), highpass(noise(0.05, 80), 1800)))],
  step: ['hits', 0.12, 0.25, () => normalise(mix(lowpass(noise(0.06, 70), 500), thump(0.07, 110, 70, 50)))],
  rocked: ['hits', 0.35, 0, () => normalise(render(1.1, (t) => Math.sin(t * TAU * (1900 + 14 * Math.sin(t * 40))) * Math.exp(-t * 3)))],
  bell: ['hits', 0.7, 0, () => normalise(mix(...[[620, 2.2, 1], [1240, 2.8, 0.6], [1868, 3.6, 0.5], [2710, 5, 0.35]].map(([h, d, g]) => tone(1.9, h, d, g))))],
  clapper: ['hits', 0.5, 0, () => normalise(mix(...[0, 0.16, 0.32].map((o) => render(0.5, (t) => (t < o ? 0 : rnd() * Math.exp(-(t - o) * 95))))))],
  heartbeat: ['heart', 0.9, 0, () => normalise(mix(thump(0.6, 70, 38, 12), render(0.6, (t) => (t < 0.2 ? 0 : Math.sin((t - 0.2) * 44 * TAU) * Math.exp(-(t - 0.2) * 14) * 0.7))))],
  cheer: ['crowd', 0.75, 0.08, () => voices(2.6, 22, 260, 0.22, swell(0.12, 0.8))],
  roar: ['crowd', 1, 0.05, () => voices(4.2, 30, 290, 0.16, swell(0.1, 0.75))],
  ooh: ['crowd', 0.7, 0.08, () => voices(1.3, 20, 215, -0.22, swell(0.16, 0.8), [[430, 7], [900, 8], [2300, 9]])],
  hover: ['ui', 0.16, 0.02, () => normalise(tone(0.05, 900, 70))],
  press: ['ui', 0.5, 0.03, () => normalise(mix(thump(0.09, 420, 180, 40), noise(0.02, 220, 0.4)))],
  release: ['ui', 0.25, 0.03, () => normalise(tone(0.07, 640, 55))],
  denied: ['ui', 0.45, 0, () => normalise(render(0.22, (t) => Math.sign(Math.sin(t * 130 * TAU)) * Math.exp(-t * 14)))],
  coin: ['ui', 0.35, 0.05, () => normalise(mix(tone(0.22, 1320, 18), render(0.22, (t) => (t < 0.05 ? 0 : Math.sin(t * 1980 * TAU) * Math.exp(-(t - 0.05) * 18)))))],
  tick: ['ui', 0.3, 0.04, () => normalise(tone(0.04, 1500, 90))],
  levelUp: ['ui', 0.8, 0, () => normalise(mix(...[523, 659, 784, 1047].map((h, i) => render(1.3, (t) => (t < i * 0.09 ? 0 : (Math.sin(t * h * TAU) + 0.4 * Math.sin(t * h * 2 * TAU)) * Math.exp(-(t - i * 0.09) * 3.4))))))],
  crateShake: ['ui', 0.6, 0.1, () => normalise(mix(lowpass(noise(0.12, 40), 900), thump(0.12, 190, 90, 32)))],
  crateOpen: ['ui', 0.9, 0, () => normalise(mix(highpass(noise(0.5, 9, 0.5), 1500), thump(0.5, 300, 50, 8), tone(1.1, 784, 4, 0.5), tone(1.1, 1175, 4, 0.4)))],
  // Menus
  select: ['ui', 0.55, 0.02, () => normalise(mix(thump(0.12, 340, 120, 30), tone(0.16, 740, 26, 0.35), tone(0.16, 1110, 30, 0.2), noise(0.015, 260, 0.5)))],
  whoosh: ['ui', 0.6, 0.05, () => normalise(mix(resonate(render(0.36, (t) => rnd() * Math.sin((t / 0.36) * Math.PI) ** 2), 900, 0.8), resonate(render(0.36, (t) => rnd() * (t / 0.36) ** 2 * (1 - t / 0.36)), 2600, 1.4, 1.5)))],
  back: ['ui', 0.45, 0.03, () => normalise(mix(thump(0.12, 520, 210, 26), resonate(render(0.16, (t) => rnd() * Math.sin((t / 0.16) * Math.PI) ** 2), 1300, 1.2, 0.6)))],
  slamIn: ['ui', 1, 0.02, () => normalise(mix(thump(0.7, 190, 38, 6, 1.4), lowpass(noise(0.22, 18, 0.9), 1300), highpass(noise(0.05, 90, 0.9), 2000), render(0.6, (t) => ((t * 110) % 1 - 0.5) * 0.4 * Math.exp(-t * 6))))],
  count: ['ui', 0.7, 0, () => normalise(mix(tone(0.3, 440, 12), tone(0.3, 880, 16, 0.4), thump(0.18, 200, 80, 20, 0.7)))],
  countGo: ['ui', 0.85, 0, () => normalise(mix(tone(0.8, 880, 5), tone(0.8, 1320, 6, 0.6), tone(0.8, 1760, 7, 0.35), thump(0.4, 200, 50, 10, 0.9)))],
  invite: ['ui', 0.55, 0.03, () => normalise(mix(resonate(render(0.3, (t) => rnd() * Math.sin((t / 0.3) * Math.PI) ** 2), 2100, 1.6, 0.8), render(0.42, (t) => (t < 0.1 ? 0 : Math.sin(TAU * (620 * t + 900 * t * t)) * Math.exp(-(t - 0.1) * 11) * 0.5))))],
  declined: ['ui', 0.55, 0, () => normalise(mix(tone(0.5, 294, 9), render(0.5, (t) => (t < 0.13 ? 0 : Math.sin(t * 208 * TAU) * Math.exp(-(t - 0.13) * 8)))))],
  radar: ['ui', 0.3, 0, () => normalise(mix(tone(0.9, 660, 5), tone(0.9, 1324, 7, 0.3)))],
  claim: ['ui', 0.8, 0, () => normalise(mix(...[659, 988, 1319].map((h, i) => render(0.9, (t) => (t < i * 0.06 ? 0 : Math.sin(t * h * TAU) * Math.exp(-(t - i * 0.06) * 5)))), highpass(noise(0.3, 12, 0.25), 4000)))],
  ko: ['voice', 0.8, 0, () => normalise(mix(...[110, 165, 220, 330].map((h) => render(1.6, (t) => ((t * h) % 1 - 0.5) * Math.exp(-t * 2.2)))))],
}

function makeBuffer(data) {
  const b = ctx.createBuffer(1, data.length, RATE)
  b.copyToChannel(data, 0)
  return b
}
function buffer(name) {
  let b = buffers.get(name)
  if (!b) buffers.set(name, (b = makeBuffer(SOUNDS[name][3]())))
  return b
}

// --- Music: one bar grid per track, rendered to loops -----------------------------------------
// Each track is a base loop plus an `edge` layer (hats, lead) that fades in when it gets tense.
const N = (n) => 440 * 2 ** ((n - 69) / 12)
const TRACKS = {
  lobby: { bpm: 92, bass: [33, 0, 0, 33, 0, 36, 0, 0, 31, 0, 0, 31, 0, 29, 0, 31], kick: 'x...x...x...x.x.', snare: '....x.......x...', chords: [[57, 60, 64], [55, 59, 62]], lead: [69, 0, 0, 72, 0, 0, 67, 0, 69, 0, 0, 64, 0, 0, 0, 0] },
  walkout: { bpm: 78, bass: [28, 28, 0, 28, 0, 0, 28, 0, 31, 31, 0, 31, 0, 0, 27, 0], kick: 'x..x....x..x..x.', snare: '....x.......x..x', chords: [[52, 59, 64], [51, 55, 58]], lead: [76, 0, 0, 0, 75, 0, 0, 0, 71, 0, 0, 0, 67, 0, 0, 0] },
  fight: { bpm: 138, bass: [29, 0, 29, 29, 0, 29, 0, 29, 32, 0, 32, 32, 0, 27, 0, 27], kick: 'x...x...x...x...', snare: '....x.......x...', chords: [[53, 56, 60], [51, 56, 60]], lead: [77, 0, 80, 0, 77, 0, 75, 0, 72, 0, 75, 0, 77, 0, 0, 0] },
  victory: { bpm: 116, bass: [36, 0, 0, 36, 0, 0, 43, 0, 41, 0, 0, 41, 0, 43, 0, 43], kick: 'x...x...x...x...', snare: '....x.......x.x.', chords: [[60, 64, 67], [57, 60, 65]], lead: [72, 0, 76, 0, 79, 0, 76, 0, 77, 0, 81, 0, 79, 0, 0, 0] },
}
function renderTrack(def) {
  const stepLen = 60 / def.bpm / 4
  const bars = 2
  const total = Math.round(stepLen * 16 * bars * RATE)
  const base = new Float32Array(total)
  const edge = new Float32Array(total)
  const add = (out, at, src, gain) => {
    const o = Math.floor(at * RATE)
    for (let i = 0; i < src.length; i++) out[(o + i) % total] += src[i] * gain
  }
  const kick = thump(0.24, 160, 45, 14)
  const snare = mix(highpass(noise(0.16, 24), 900), thump(0.1, 240, 170, 30, 0.6))
  const hat = highpass(noise(0.05, 80), 5000)
  for (let bar = 0; bar < bars; bar++) {
    for (let i = 0; i < 16; i++) {
      const at = (bar * 16 + i) * stepLen
      if (def.kick[i] === 'x') add(base, at, kick, 0.8)
      if (def.snare[i] === 'x') add(base, at, snare, 0.42)
      add(edge, at, hat, i % 4 === 2 ? 0.5 : 0.25)
      if (def.bass[i]) {
        const hz = N(def.bass[i] + (bar === 1 && i >= 8 ? -2 : 0))
        add(base, at, lowpass(render(stepLen * 1.7, (t) => (((t * hz) % 1) - 0.5 + 0.4 * Math.sin(t * hz * TAU)) * Math.exp(-t * 5)), 620), 0.85)
      }
      if (def.lead[i]) {
        const hz = N(def.lead[i])
        add(edge, at, lowpass(render(stepLen * 3, (t) => (((t * hz) % 1) - 0.5 + ((t * hz * 1.006) % 1) - 0.5) * Math.exp(-t * 6)), 2600), 0.3)
      }
    }
    const len = stepLen * 16
    for (const n of def.chords[bar % def.chords.length]) {
      const hz = N(n)
      add(base, bar * len, lowpass(render(len, (t) => (((t * hz) % 1) + ((t * hz * 1.004) % 1) - 1) * Math.min(1, t * 6) * Math.exp(-t * 0.9)), 900), 0.16)
    }
  }
  return [normalise(base, 0.8), normalise(edge, 0.55)]
}

let track = null // { name, gain, edge, sources }
let wanted = 'lobby'
let tension = 0

function startTrack(name) {
  const def = TRACKS[name]
  let pair = buffers.get(`music:${name}`)
  if (!pair) buffers.set(`music:${name}`, (pair = renderTrack(def).map(makeBuffer)))
  const gain = ctx.createGain()
  const edge = ctx.createGain()
  gain.gain.value = 0
  edge.gain.value = tension
  gain.connect(groups.music)
  edge.connect(gain)
  const at = ctx.currentTime + 0.05
  const sources = pair.map((b, i) => {
    const s = ctx.createBufferSource()
    s.buffer = b
    s.loop = true
    s.connect(i ? edge : gain)
    s.start(at)
    return s
  })
  return { name, gain, edge, sources }
}

// Only one track is ever audible: the old one fades out while the new one fades in.
export function music(name, fade = 1.2) {
  wanted = name
  if (!ctx || track?.name === name) return
  const now = ctx.currentTime
  const old = track
  if (old) {
    old.gain.gain.cancelScheduledValues(now)
    old.gain.gain.setTargetAtTime(0, now, fade / 3)
    old.sources.forEach((s) => s.stop(now + fade * 1.5))
    setTimeout(() => old.gain.disconnect(), fade * 1500 + 200)
  }
  track = name ? startTrack(name) : null
  track?.gain.gain.setTargetAtTime(1, now + (old ? fade / 3 : 0), fade / 3)
}
// 0..1: brings in the hats and lead (last ten seconds of a round).
export function setTension(v) {
  tension = v
  if (ctx && track) track.edge.gain.setTargetAtTime(v, ctx.currentTime, 0.4)
}
// Lowers the music for a moment (announcer, knockout).
export function duck(seconds = 1.5, to = 0.3) {
  if (!ctx) return
  const g = groups.music.gain
  const now = ctx.currentTime
  g.cancelScheduledValues(now)
  g.setTargetAtTime(LEVELS.music * volumes.music * to, now, 0.06)
  g.setTargetAtTime(LEVELS.music * volumes.music, now + seconds, 0.35)
}
// The knockout: everything but the heartbeat goes under water.
export function muffle(on, time = 0.12) {
  if (!ctx) return
  world.frequency.cancelScheduledValues(ctx.currentTime)
  world.frequency.setTargetAtTime(on ? 260 : 19000, ctx.currentTime, on ? time : 0.25)
}

// --- Crowd bed ------------------------------------------------------------------------------
let bed = null
export function crowdLevel(v) {
  if (!ctx) return
  if (!bed) {
    const src = ctx.createBufferSource()
    src.buffer = makeBuffer(loopable(voices(5, 26, 190, 0, () => 1, [[420, 2.5], [900, 3], [1700, 4]])))
    src.loop = true
    bed = ctx.createGain()
    bed.gain.value = 0
    src.connect(bed).connect(groups.crowd)
    src.start()
  }
  bed.gain.setTargetAtTime(v * 0.55, ctx.currentTime, 0.5)
}

// --- Playing ----------------------------------------------------------------------------------
let active = 0
export function play(name, { gain = 1, rate = 1, pan = 0, delay = 0 } = {}) {
  if (!ctx || pauses.size || ctx.state !== 'running') return
  const spec = SOUNDS[name]
  const now = ctx.currentTime
  // The same sound twice within 25 ms is one sound; quiet sounds give way when it gets busy.
  if (now - (lastPlayed.get(name) ?? -1) < 0.025 || (active >= MAX_VOICES && (spec[1] * gain < 0.7 || active >= MAX_VOICES + 10))) return
  lastPlayed.set(name, now)
  const src = ctx.createBufferSource()
  src.buffer = buffer(name)
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * spec[2])
  const ch = channels.pop() ?? (() => {
    const g = ctx.createGain()
    const p = ctx.createStereoPanner()
    g.connect(p)
    return { g, p }
  })()
  ch.g.gain.value = spec[1] * gain
  ch.p.pan.value = Math.max(-1, Math.min(1, pan))
  src.connect(ch.g)
  ch.p.connect(groups[spec[0]])
  active++
  src.onended = () => {
    active--
    src.disconnect()
    ch.p.disconnect()
    channels.push(ch)
  }
  src.start(now + delay)
}

// --- Announcer --------------------------------------------------------------------------------
let announcer = null
export function say(text, { rate = 0.95, pitch = 0.5 } = {}) {
  try {
    const synth = window.speechSynthesis
    if (!synth || !ctx || pauses.size || volumes.master <= 0) return
    if (!announcer) {
      const all = synth.getVoices().filter((v) => v.lang.startsWith('en'))
      announcer = all.find((v) => /male|david|mark|daniel|george|guy/i.test(v.name) && !/female/i.test(v.name)) ?? all[0] ?? null
    }
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    if (announcer) u.voice = announcer
    u.rate = rate
    u.pitch = pitch
    u.volume = clamp01(LEVELS.voice * volumes.master)
    synth.speak(u)
    duck(1.2 + text.length * 0.05, 0.4)
  } catch {
    // No speech on this device: the on-screen text says the same.
  }
}

// --- Start, volume, pause ------------------------------------------------------------------------
function applyVolumes() {
  if (!ctx) return
  master.gain.setTargetAtTime(pauses.size ? 0 : volumes.master, ctx.currentTime, 0.03)
  groups.music.gain.setTargetAtTime(LEVELS.music * volumes.music, ctx.currentTime, 0.05)
}
// v: 0..1
export function setVolume(which, v) {
  volumes[which] = clamp01(v)
  applyVolumes()
}
export function setPaused(reason, on) {
  if (on) pauses.add(reason)
  else pauses.delete(reason)
  if (!ctx) return
  applyVolumes()
  if (pauses.size) {
    window.speechSynthesis?.cancel()
    ctx.suspend?.().catch(() => {})
  } else ctx.resume?.().catch(() => {})
}

// Browsers only allow sound after a tap. Safe to call on every one.
export function unlock() {
  if (ctx) {
    if (ctx.state === 'suspended' && !pauses.size) ctx.resume().catch(() => {})
    return
  }
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  try {
    ctx = new AC()
  } catch {
    return
  }
  master = ctx.createGain()
  const limiter = (limiterNode = ctx.createDynamicsCompressor())
  Object.entries({ threshold: -9, knee: 6, ratio: 16, attack: 0.002, release: 0.14 }).forEach(([k, v]) => (limiter[k].value = v))
  master.connect(limiter).connect(ctx.destination)
  world = ctx.createBiquadFilter()
  world.type = 'lowpass'
  world.frequency.value = 19000
  world.connect(master)
  for (const [name, level] of Object.entries(LEVELS)) {
    groups[name] = ctx.createGain()
    groups[name].gain.value = level
    groups[name].connect(name === 'voice' || name === 'ui' ? master : world)
  }
  groups.heart = groups.voice
  applyVolumes()
  music(wanted, 0.6)
  // Build the rest in small slices so the first punch never waits for its sound.
  const names = Object.keys(SOUNDS)
  const next = () => {
    const name = names.shift()
    if (!name) return
    buffer(name)
    setTimeout(next, 30)
  }
  next()
}
export function installAudio() {
  for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, unlock, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => setPaused('hidden', document.hidden))
}
// Development: loudest sample right now, after the limiter (1 = clipping).
let meterNode = null
export function meter() {
  if (!ctx) return 0
  if (!meterNode) {
    meterNode = ctx.createAnalyser()
    meterNode.fftSize = 2048
    limiterNode.connect(meterNode)
  }
  const d = new Float32Array(2048)
  meterNode.getFloatTimeDomainData(d)
  return d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
}
export const audioDebug = () => ({ state: ctx?.state, active, pooled: channels.length, track: track?.name, pauses: [...pauses], built: buffers.size })
