// Watches the real frame rate and lowers the picture quality in small steps when it cannot keep up:
// resolution, glow, crowd and light beams first, shadows last. Hit effects and controls are never
// touched. If two steps change nothing the display itself is capped (battery saver, 30 Hz), so the
// quality is given back.
const STEPS = [
  {},
  { dpr: 1.25 },
  { dpr: 1.25, bloom: false },
  { dpr: 1, bloom: false, crowd: 0.7 },
  { dpr: 1, bloom: false, crowd: 0.5, beams: 0, shadowMap: 512 },
  { dpr: 0.85, bloom: false, crowd: 0.35, beams: 0, shadowMap: 512 },
  { dpr: 0.7, bloom: false, crowd: 0.25, beams: 0, shadows: false },
]
export function createGovernor(apply) {
  let preset = null
  let level = 0
  let sum = 0
  let n = 0
  let warm = 0
  let history = []
  let stopped = false
  const current = () => {
    const s = STEPS[level]
    return { ...preset, ...s, dpr: Math.min(preset.dpr, s.dpr ?? 9), crowd: preset.crowd * (s.crowd ?? 1), bloom: preset.bloom && s.bloom !== false, shadows: preset.shadows && s.shadows !== false, shadowMap: Math.min(preset.shadowMap, s.shadowMap ?? 1e5), beams: Math.min(preset.beams, s.beams ?? 1) }
  }
  return {
    setPreset(p) {
      preset = p
      level = 0
      history = []
      stopped = false
      warm = 0
      apply(current())
    },
    frame(dt) {
      if (stopped || !preset || dt > 0.12) return
      warm += dt
      if (warm < 3) return // shaders compile and content loads in the first seconds
      sum += dt
      n++
      if (sum < 2) return
      const avg = sum / n
      sum = n = 0
      if (avg < 1 / 53) return
      history.push(avg)
      if (history.length >= 3 && history.at(-1) > history.at(-3) * 0.95) {
        level = Math.max(0, level - 2)
        stopped = true
      } else if (level < STEPS.length - 1) level++
      else stopped = true
      warm = 1.5
      apply(current())
    },
    get level() {
      return level
    },
  }
}
