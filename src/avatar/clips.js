import { Euler, Quaternion } from 'three'
import * as bloxity from '../bloxity.js'

// Bloxity emotes and bought walks: keyframe clips on the shared rig. Values are degree offsets from
// the bind pose (euler XYZ, multiplied onto each bone's bind rotation), eased between keys.
const RAD = Math.PI / 180
const e = new Euler(), q = new Quaternion(), q2 = new Quaternion()

function sample(keys, t, out) {
  let i = 0
  while (i < keys.length - 1 && keys[i + 1][0] <= t) i++
  const a = keys[i]
  const b = keys[Math.min(i + 1, keys.length - 1)]
  let u = b[0] > a[0] ? Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))) : 0
  u = u * u * (3 - 2 * u)
  return out.set((a[1] + (b[1] - a[1]) * u) * RAD, (a[2] + (b[2] - a[2]) * u) * RAD, (a[3] + (b[3] - a[3]) * u) * RAD, 'XYZ')
}
// Broken data is no clip, never an exception.
const valid = (c) => c && c.len > 0 && c.tracks && Object.values(c.tracks).every((k) => Array.isArray(k) && k.length && k.every((x) => Array.isArray(x) && x.length >= 4 && x.every(Number.isFinite)))

// Lays the clip at time `t` over whatever pose the bones have, by `weight`.
export function applyClip(root, clip, t, weight) {
  const at = clip.loop ? t % clip.len : Math.min(t, clip.len)
  for (const [name, keys] of Object.entries(clip.tracks)) {
    const bone = root.nodes[name]
    const bind = root.bind?.[name]
    if (!bone || !bind) continue
    bone.quaternion.slerp(q2.copy(bind).multiply(q.setFromEuler(sample(keys, at, e))), weight)
  }
}

let catalogue = null
const emotes = () =>
  (catalogue ??= bloxity.sdk()
    ? fetch(`${bloxity.apiUrl()}/v1/avatar/emotes`).then((r) => r.json()).then((list) => new Map((Array.isArray(list) ? list : list?.emotes ?? []).filter((x) => valid(x.clip)).map((x) => [x.id, x.clip]))).catch(() => {
        catalogue = null
        return new Map()
      })
    : Promise.resolve(new Map()))

// Plays emotes on one character.
export class EmotePlayer {
  constructor() {
    this.id = ''
    this.clip = null
    this.t = 0
    this.w = 0
  }
  async play(id) {
    this.id = id
    if (!id) return
    const clip = (await emotes()).get(id)
    if (this.id !== id) return
    this.clip = clip ?? null // unknown emotes are ignored
    this.t = 0
  }
  stop() {
    this.id = ''
  }
  // Call after the normal pose. Returns true while it shows.
  update(dt, root) {
    if (!this.clip) return false
    this.t += dt
    if (!this.clip.loop && this.t > this.clip.len) this.id = ''
    this.w = Math.max(0, Math.min(1, this.w + (this.id ? dt : -dt) / 0.1))
    if (this.w <= 0) {
      if (!this.id) this.clip = null
      return false
    }
    applyClip(root, this.clip, this.t, this.w)
    return true
  }
}

// A player's bought walk, or null for the game's own.
export async function walkOf(look) {
  const id = look?.equipped?.walkId
  if (!id || id === '-1') return null
  try {
    const walk = await bloxity.sdk()?.avatar?.getWalkById?.(id)
    return valid(walk?.clip) ? { ...walk.clip, loop: true } : null
  } catch {
    return null
  }
}
