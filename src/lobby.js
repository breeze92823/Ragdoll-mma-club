import { Group, Scene } from 'three'
import { SPAWN, SPAWN_FACING } from './config.js'
import * as audio from './audio.js'
import { BAGS, RING, SCREEN, buildGym } from './gym.js'
import { createLighting } from './lighting.js'
import { disposeCharacter } from './avatar/character.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { inputState, onKey, setLobbyInput } from './input.js'
import { createPlayerBody, interpolate, player, resetPlayer, respawn } from './player.js'
import { syncYawToPlayer, update as updateCamera } from './camera.js'
import { onModeChanged, toggleMode } from './modes.js'
import { stepPhysics } from './physics.js'
import { EmotePlayer, applyClip } from './avatar/clips.js'

// The fight gym as a place to walk around in: your avatar, the others (remotePlayers.js), bags to
// punch and one context action for whatever is close.
export class Lobby {
  constructor(stage, renderer) {
    this.scene = new Scene()
    this.lighting = createLighting(this.scene, renderer, stage.preset())
    this.gym = buildGym(this.scene)
    this.stage = stage
    this.group = new Group()
    this.scene.add(this.group)
    this.avatar = null
    this.animator = null
    this.active = false
    this.action = null // { label, run }
    this.spots = [] // extra () => action | null, checked first (other players, the screen)
    this.punchT = 0
    this.combo = 0
    this.emote = new EmotePlayer()
    this.walk = null // the player's own bought walk
    this.walkT = 0
    createPlayerBody()
    syncYawToPlayer()
    onModeChanged((m) => (this.group.visible = m !== 'player'))
    onKey('KeyV', toggleMode)
    onKey('KeyR', respawn)
    onKey('KeyE', () => this.act())
    window.addEventListener('mousedown', (e) => {
      if (this.active && e.button === 0 && this.action?.punch) this.act()
    })
  }
  setAvatar(root) {
    if (this.avatar) {
      this.group.remove(this.avatar)
      disposeCharacter(this.avatar)
    }
    disposeAnimator(this.animator)
    this.avatar = root
    this.group.position.set(0, 0, 0)
    this.group.rotation.y = 0
    this.group.add(root)
    this.animator = makeAnimator(root)
  }
  enter() {
    this.active = true
    this.stage.setScene(this.scene)
    this.stage.camera.near = 0.1
    setLobbyInput(true)
    audio.music('lobby')
    audio.crowdLevel(0.06)
  }
  leave() {
    this.active = false
    setLobbyInput(false)
  }
  respawn() {
    resetPlayer(SPAWN, SPAWN_FACING)
    syncYawToPlayer()
  }
  act() {
    if (this.active) this.action?.run()
  }
  punch(i) {
    if (this.punchT > 0) return
    this.punchT = 0.26
    this.combo = (this.combo + 1) % 3
    const b = BAGS[i]
    const p = player.position
    const d = Math.hypot(b.x - p.x, b.z - p.z) || 1
    player.facing = Math.atan2(b.x - p.x, b.z - p.z)
    this.gym.hitBag(i, (b.x - p.x) / d, (b.z - p.z) / d, this.combo === 2 ? 1.5 : 0.9)
    this.swing = 1
  }
  findAction() {
    for (const s of this.spots) {
      const a = s()
      if (a) return a
    }
    const p = player.position
    const i = BAGS.findIndex((b) => Math.hypot(b.x - p.x, b.z - p.z) < 1.9)
    return i >= 0 ? { label: 'PUNCH', punch: true, run: () => this.punch(i) } : null
  }
  update(dt) {
    stepPhysics(dt)
    interpolate()
    const r = player.renderPosition
    this.group.position.set(r.x, r.y, r.z)
    this.group.rotation.y = player.facing
    this.speed = Math.hypot(player.velocity.x, player.velocity.z)
    this.animator?.update(dt, { grounded: player.grounded, speed: this.speed, verticalVelocity: player.velocity.y, turn: 0 })
    if (this.avatar) {
      if (this.walk && player.grounded && this.speed > 0.4 && this.speed < 5.6) applyClip(this.avatar, this.walk, (this.walkT += (dt * this.speed) / 4.6), 1)
      if (this.speed > 0.6 || !player.grounded) this.onMoved?.()
      this.emote.update(dt, this.avatar)
    }
    this.punchT -= dt
    if (this.swing > 0 && this.avatar) {
      // A quick alternating punch layered over the walk.
      this.swing = Math.max(0, this.swing - dt * 5)
      const arm = this.avatar.nodes[this.combo % 2 ? 'ArmL1' : 'ArmR1']
      const k = Math.sin(this.swing * Math.PI)
      const b = this.animator.rig.bindings.find((x) => x.bone === arm)
      if (b) arm.quaternion.slerp(this.animator.rig.qa.setFromAxisAngle(b.axisX, -1.55).multiply(b.rest), k)
    }
    this.gym.update(dt)
    updateCamera(this.stage.camera, dt)
    this.lighting.update(this.group.position)
    const a = this.findAction()
    if (a?.label !== this.action?.label) this.onAction?.(a)
    this.action = a
  }
  setQuality(q) {
    this.lighting.setShadows(q)
  }
}
export { RING, SCREEN, inputState }
