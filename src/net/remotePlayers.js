import { Group } from 'three'
import { buildAvatar, unpackLook } from '../avatar/build.js'
import { disposeCharacter } from '../avatar/character.js'
import { disposeAnimator, makeAnimator } from '../avatar/animator.js'
import { EmotePlayer, applyClip, walkOf } from '../avatar/clips.js'
import { label } from '../propkit.js'
import * as bloxity from '../bloxity.js'
import { titleName } from '../shared/progress.js'
import { net } from './net.js'

// The other players in the gym lobby: their own avatar, walk, emotes, name and chat bubbles.
const TAG_Y = 2.35
export class RemotePlayers {
  constructor(scene) {
    this.scene = scene
    this.all = new Map() // sessionId -> view
    this.building = 0
  }
  sync(state) {
    const players = state?.players
    if (!players) return this.clear()
    for (const id of [...this.all.keys()]) if (!players.has(id)) this.remove(id)
    players.forEach((p, id) => {
      if (id === net.id) return
      let v = this.all.get(id)
      if (!v) this.all.set(id, (v = this.add(id, p)))
      v.p = p
      const look = `${p.outfit}|${p.avatar}`
      if (v.look !== look) {
        v.look = look
        this.dress(v)
      }
      const crowned = state.champion === id
      const tag = `${p.username}|${p.level}|${p.title}|${crowned}`
      if (v.tagText !== tag) {
        v.tagText = tag
        if (v.tag) {
          v.group.remove(v.tag)
          v.tag.material.map.dispose()
          v.tag.material.dispose()
        }
        v.tag = label(`${crowned ? '👑 ' : ''}${p.username}  LV ${p.level}${p.title ? ` · ${titleName(p.title)}` : ''}`, 0.26, { outlineWidth: 12 })
        v.tag.position.y = TAG_Y
        v.group.add(v.tag)
      }
      if (v.emoteId !== p.emote) {
        v.emoteId = p.emote
        v.emote.play(p.emote)
      }
    })
  }
  add(id, p) {
    const group = new Group()
    group.position.set(p.x, p.y, p.z)
    group.rotation.y = p.yaw
    this.scene.add(group)
    return { id, p, group, root: null, animator: null, emote: new EmotePlayer(), walk: null, walkT: 0, look: null, tag: null, speed: 0, version: 0 }
  }
  async dress(v) {
    const mine = ++v.version
    const look = unpackLook(v.p.avatar)
    const root = await buildAvatar(look || v.p.outfit ? { ...look, outfit: v.p.outfit } : null)
    const walk = await walkOf(look)
    if (mine !== v.version || !this.all.has(v.id)) return disposeCharacter(root)
    if (v.root) {
      v.group.remove(v.root)
      disposeCharacter(v.root)
    }
    disposeAnimator(v.animator)
    const { x, y, z } = v.group.position
    const yaw = v.group.rotation.y
    v.group.position.set(0, 0, 0)
    v.group.rotation.y = 0
    v.group.add(root)
    v.root = root
    v.walk = walk
    v.animator = makeAnimator(root)
    v.group.position.set(x, y, z)
    v.group.rotation.y = yaw
  }
  remove(id) {
    const v = this.all.get(id)
    if (!v) return
    this.all.delete(id)
    this.scene.remove(v.group)
    disposeCharacter(v.root)
    v.tag?.material.map.dispose()
    v.tag?.material.dispose()
  }
  clear() {
    for (const id of [...this.all.keys()]) this.remove(id)
  }
  byUser(userId) {
    if (!userId) return null
    for (const v of this.all.values()) if (v.p.userId === userId) return v
    return null
  }
  // The closest player within reach, for "Challenge".
  nearest(x, z, reach = 2.8) {
    let best = null
    let d = reach
    for (const v of this.all.values()) {
      const k = Math.hypot(v.group.position.x - x, v.group.position.z - z)
      if (v.group.visible && k < d) {
        d = k
        best = v
      }
    }
    return best
  }
  update(dt) {
    const k = 1 - Math.exp(-10 * dt)
    for (const v of this.all.values()) {
      const p = v.p
      // Whoever is fighting is in the cage, not here.
      v.group.visible = !p.busy || p.busy === 'queue'
      if (!v.group.visible) continue
      const g = v.group
      const dx = p.x - g.position.x
      const dz = p.z - g.position.z
      if (Math.hypot(dx, dz) > 6) g.position.set(p.x, p.y, p.z)
      else {
        g.position.x += dx * k
        g.position.y += (p.y - g.position.y) * k
        g.position.z += dz * k
      }
      g.rotation.y += Math.atan2(Math.sin(p.yaw - g.rotation.y), Math.cos(p.yaw - g.rotation.y)) * k
      v.speed += (p.speed - v.speed) * k
      if (!v.root) continue
      const grounded = p.y < 0.8
      v.animator.update(dt, { grounded, speed: v.speed, verticalVelocity: 0, turn: 0 })
      if (v.walk && grounded && v.speed > 0.4 && v.speed < 5.6) {
        v.walkT += dt * (v.speed / 4.6)
        applyClip(v.root, v.walk, v.walkT, 1)
      }
      v.emote.update(dt, v.root)
    }
  }
  bubble(v, text) {
    bloxity.bubble(v.group, text, 2.75)
  }
}
