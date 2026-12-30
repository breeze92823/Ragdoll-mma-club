import { Vector3 } from 'three'
import { ATTACK, DOWN, OUT, RISING } from '../shared/sim.js'
import { BODY, HEAD, HEAD_KICK, JAB, LEGS, RAGE_STRIKE, TICK_RATE, isCross, isPunch } from '../shared/moves.js'
import * as audio from '../audio.js'
import { readInput } from './controls.js'
import { motionScale } from './camera.js'
import { nextRagdollFrame } from './ragdoll.js'

// Runs one fight on screen: takes events from the session and turns each into the full set of
// effects (freeze, flash, sweat, sound, camera, reaction, pop-up, vibration). All of it is scaled
// by strength, and none of it touches the rules or their timing. The hit freeze is part of the rules
// (`e.stop` ticks, the same for both players); here the bodies only hold their pose for as long.
const p = new Vector3()
const mid = { x: 0, z: 0 }
const lying = { x: 0, z: 0 }
const LIMB_COLORS = ['#ff6a4a', '#6aa2ff']
const frozenFor = (e) => (e.stop ?? 0) / TICK_RATE
const vibrate = (ms) => {
  try {
    if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(ms)
  } catch {
    // Not supported.
  }
}

export class Fight {
  // hooks: { onEvent(e), crowd(level), onOver(result) }
  constructor({ session, fighters, effects, camera, hud, referee = null, hooks = {}, spectator = false, recorder = null, replay = false, inputFilter = (r) => r }) {
    Object.assign(this, { session, fighters, effects, cam: camera, hud, referee, hooks, spectator, recorder, replay, inputFilter })
    this.base = replay ? 0.5 : 1 // replays run in slow motion throughout
    this.slow = this.base
    this.slowT = 0
    this.heart = 0
    this.over = false
    this.koT = -1
    this.stats = { counters: 0 }
    for (const f of fighters) {
      f.onSlam = (x, z, speed) => this.slam(x, z, speed)
      f.view = session.view(session.state, f.corner)
      f.onStep = () => audio.play('step')
    }
    camera.snap()
  }

  update(realDt) {
    // Slow motion exists only for the picture, and only once the fight is decided.
    if (this.slowT > 0) {
      this.slowT -= realDt
      if (this.slowT <= 0) this.slow = this.base
    }
    const dt = realDt * this.slow
    const s = this.session
    const read = this.spectator ? null : this.inputFilter(() => readInput(this.cam.angle))
    const events = s.update(this.replay ? dt : realDt, read)
    for (const e of events) this.on(e)
    nextRagdollFrame()
    const [a, b] = this.fighters
    if (!(this.overT > 0.35)) {
      a.setView(s.view(s.state, 0))
      b.setView(s.view(s.state, 1))
      this.recorder?.capture(realDt, [a.view, b.view], events)
    }
    a.update(dt, b)
    b.update(dt, a)
    for (const f of this.fighters) {
      if (f.strikeW > 0.35) this.effects.trail(f.corner, f.fist(f.limb, p), f.strikeW, LIMB_COLORS[f.corner])
      else this.effects.trail(f.corner, f.fist(f.limb ?? 'ArmL', p), 0)
    }
    if (s.state.phase === 'over') {
      // The rules have stopped: the winner relaxes, the loser is a ragdoll.
      this.overT = (this.overT ?? 0) + dt
      const w = s.state.result.winner
      if (this.overT > 0.35) this.fighters.forEach((f, i) => (i === w || w < 0 || s.state.result.method === 'DEC' || s.state.result.method === 'FORFEIT') && f.view && (f.view = null))
    } else this.overT = 0
    this.referee?.direct(dt, this.focus(), this.cam.angle, s.state.phase === 'count' ? 'count' : s.state.phase === 'over' ? 'stop' : 'watch', this.downAt())
    for (const f of this.fighters) {
      // Sparks gather on a power strike while it is held.
      if (f.power > 0.5 && !(f.freeze > 0) && Math.random() < dt * 40) this.effects.sparks(f.fist(f.limb ?? 'ArmR', p), '#ffb347', 2, 1.4, 0.04, 0.3, 3)
    }
    // Someone is about to go down: the whole hall is on its feet.
    if (s.state.phase === 'fight' && s.state.f.some((f) => f.rocked > 0) && (this.loudT = (this.loudT ?? 0) - realDt) <= 0) {
      this.loudT = 0.45
      this.hooks.crowd?.(1)
    }
    this.effects.update(dt, this.cam.camera, realDt)
    this.cam.update(realDt, a, b, s.me === 1 ? -1 : 1)
    this.hud.update(s.state, realDt)
    if (this.heart > 0) {
      this.heart -= realDt
      this.beatT = (this.beatT ?? 0) - realDt
      if (this.beatT <= 0) {
        this.beatT = 0.85
        audio.play('heartbeat')
      }
      if (this.heart <= 0) {
        audio.muffle(false)
        audio.play('roar')
        this.hooks.crowd?.(1)
      }
    }
  }

  focus() {
    const [a, b] = this.fighters
    mid.x = (a.cx + b.cx) / 2
    mid.z = (a.cz + b.cz) / 2
    return mid
  }
  downAt() {
    const f = this.fighters[this.session.state.down]
    if (!f) return null
    lying.x = f.cx
    lying.z = f.cz
    return lying
  }
  panOf(i) {
    return i === this.session.me ? -0.25 : 0.25
  }

  on(e) {
    const { hud, effects } = this
    const [att, def] = e.i === undefined ? [] : [this.fighters[e.i], this.fighters[1 - e.i]]
    switch (e.k) {
      case 'ready':
        hud.message(`ROUND ${e.round}`, 'gold')
        audio.say(`Round ${e.round}`)
        audio.setTension(0)
        break
      case 'bell':
        audio.play('bell')
        hud.message('FIGHT!', 'red')
        setTimeout(() => hud.message(''), 650)
        this.hooks.crowd?.(0.5)
        break
      case 'tenSeconds':
        audio.play('clapper')
        audio.setTension(1)
        break
      case 'swing':
        audio.play(isPunch(e.m) ? 'swish' : 'swishHeavy', { pan: this.panOf(e.i), rate: isCross(e.m) ? 0.85 : 1 })
        break
      case 'charge':
        audio.play('charge', { pan: this.panOf(e.i) })
        break
      case 'power':
        audio.play('swishHeavy', { gain: 1.5, rate: 0.75, pan: this.panOf(e.i) })
        att.fist(att.limb ?? 'ArmR', p)
        effects.ring(p, 0.8, '#ffb347', 0.22)
        break
      case 'dodge':
        audio.play('dodge', { pan: this.panOf(e.i) })
        effects.dust(att.x, att.z, 7)
        break
      case 'slip':
        hud.pop(e.i, 'DODGED!', 'perfect')
        audio.play('dodge', { gain: 1.6, rate: 1.35, pan: this.panOf(e.i) })
        this.hooks.crowd?.(0.55)
        break
      case 'cage':
        // here e.i is the one who hit the fence
        this.fighters[e.i].freeze = this.fighters[1 - e.i].freeze = frozenFor(e)
        this.fighters[e.i].stumble = 0.5
        this.fighters[e.i].kick('bodyX', 12)
        this.fighters[e.i].kick('headX', 11)
        audio.play('cage', { pan: this.panOf(e.i) })
        this.hooks.cage?.(e.x, e.z)
        this.cam.shake(0.05, 0.3)
        hud.pop(1 - e.i, 'CAGE SLAM!', 'counter')
        this.hooks.crowd?.(0.85)
        break
      case 'rage':
        att.freeze = def.freeze = frozenFor(e)
        att.fist('ArmR', p)
        audio.play('rage')
        audio.duck(1, 0.4)
        effects.flash(p, 1.7, '#ff6a2e', 0.3)
        effects.ring(p, 2.2, '#ff4a1c', 0.5)
        effects.sparks(p, '#ff8a3c', 40, 5, 0.06, 0.7, 2)
        this.cam.lean(1, 1.1)
        this.hooks.flash?.()
        hud.pop(e.i, 'RAGE STRIKE!', 'counter')
        this.hooks.crowd?.(1)
        break
      case 'hit':
        this.hit(e, att, def)
        break
      case 'blocked': {
        const power = e.m === HEAD_KICK ? 0.7 : isCross(e.m) ? 0.45 : e.m === JAB ? 0.2 : 0.45
        att.connect(e.m, def)
        att.fist(att.limb ?? 'ArmL', p)
        def.react({ ...e, zone: HEAD, power }, true)
        att.freeze = def.freeze = frozenFor(e)
        audio.play('block', { gain: 0.6 + power * 0.6, rate: 1.15 - power * 0.3, pan: this.panOf(1 - e.i) })
        effects.sparks(p, '#cfd6e6', 5 + 8 * power, 2.2, 0.035, 0.25)
        this.cam.punch(att.fx, att.fz, power * 0.3)
        break
      }
      case 'perfect': {
        // here e.i is the defender
        const d = this.fighters[e.i]
        d.fist('ArmL', p)
        this.fighters[1 - e.i].kick('bodyX', -9)
        d.freeze = this.fighters[1 - e.i].freeze = frozenFor(e)
        audio.play('perfect')
        audio.play('block')
        effects.flash(p, 1.2, '#8beaff', 0.2)
        effects.ring(p, 1.1, '#8beaff', 0.35)
        effects.sparks(p, '#8beaff', 22, 4.5, 0.045, 0.4)
        hud.pop(e.i, 'PERFECT BLOCK!', 'perfect')
        if (e.i === this.session.me) vibrate(25)
        this.hooks.crowd?.(0.7)
        break
      }
      case 'guardBreak':
        att.fist(att.limb ?? 'ArmR', p)
        def.react({ ...e, zone: HEAD, power: 0.9 }, false)
        att.freeze = def.freeze = frozenFor(e)
        audio.play('guardBreak')
        effects.flash(p, 1.3, '#ffb3a0', 0.18)
        effects.sparks(p, '#ffd9c9', 30, 5, 0.05, 0.45)
        if (e.heavy) audio.play('bass')
        this.cam.punch(att.fx, att.fz, e.heavy ? 1.2 : 0.9)
        hud.pop(e.i, 'GUARD BREAK!', 'break')
        break
      case 'knockdown': {
        const d = this.fighters[e.i]
        d.fall?.(e, 0.62)
        audio.play('ooh')
        hud.pop(1 - e.i, 'KNOCKDOWN!', 'counter')
        this.hooks.crowd?.(1)
        audio.duck(3, 0.35)
        this.cam.shake(0.05, 0.3)
        break
      }
      case 'count':
        if (e.n < 10) {
          hud.message(String(e.n), 'gold')
          audio.play('tick', { gain: 2, rate: 0.6 })
          audio.say(String(e.n), { rate: 1.25, pitch: 0.8 })
        }
        break
      case 'getUp':
        this.fighters[e.i].stand?.()
        hud.message('')
        audio.play('cheer')
        if (e.revive) this.resume()
        break
      case 'roundEnd':
        audio.play('bell')
        audio.play('cheer', { gain: 0.7 })
        audio.setTension(0)
        hud.message(`END OF ROUND ${e.round}`)
        this.hooks.crowd?.(0.3)
        break
      case 'reset':
        break
      case 'finish':
        this.finish(e)
        break
      case 'over':
        this.over = true
        if (e.method === 'KO' && this.koT < 0) this.koT = 0
        break
    }
    if (!this.replay) this.hooks.onEvent?.(e)
  }

  hit(e, att, def) {
    const { hud, effects, cam } = this
    const heavy = e.m !== JAB
    const level = e.level ?? 1
    const power = Math.min(1.6, (e.dmg / 6.5) * (e.counter ? 1.05 : 1) + 0.12 + (level - 1) * 0.16)
    e.power = power
    att.connect(e.m, def)
    def.point(e.zone, p)
    p.x += (att.x + att.fx * att.lunge - p.x) * 0.22
    p.z += (att.z + att.fz * att.lunge - p.z) * 0.22
    if (e.zone === HEAD) p.y += 0.05

    att.freeze = def.freeze = frozenFor(e)
    def.react(e, false)
    if (!this.replay) def.bruise(e.zone, this.session.state.f[def.corner].hp[e.zone])

    const pan = this.panOf(def.corner)
    // Every hit of a combo sounds a step higher than the one before.
    const rate = 1 + 0.07 * Math.min(4, e.combo - 1)
    if (!isPunch(e.m) && e.m !== RAGE_STRIKE) audio.play('kick', { gain: 0.6 + power * 0.4, pan, rate })
    else audio.play(heavy ? 'gloveHeavy' : 'gloveLight', { gain: 0.65 + power * 0.4, pan, rate })
    if (level > 1) audio.play('bass', { gain: level === 3 ? 1 : 0.65, pan })
    if (e.zone !== HEAD || heavy) audio.play('body', { gain: 0.35 + power * 0.5, rate: e.zone === HEAD ? 1.25 : 0.95, pan })
    if (e.counter) audio.play('counter', { pan })
    if (power > 0.95) audio.play('ooh', { gain: Math.min(1, power - 0.2) })

    effects.flash(p, 0.75 + power * 0.8, e.counter ? '#ffb06a' : '#fff4dc', 0.06 + power * 0.03)
    effects.sweat(p, e.nx, e.nz, power, e.zone === LEGS ? 0.4 : 1)
    if (level === 3) effects.sparks(p, '#fff0c0', 16, 5.5, 0.045, 0.35)
    if (e.counter || level > 1) effects.ring(p, 0.8 + power * 0.7, e.counter ? '#ff8a3c' : '#ffffff', 0.28)
    if (e.counter) effects.sparks(p, '#ffb347', 18, 5, 0.05, 0.4)

    cam.punch(e.nx, e.nz, power)
    if (e.combo > 1) cam.lean(Math.min(1, 0.3 * (e.combo - 1)), 0.9)
    if (e.counter) cam.lean(0.7, 0.6)
    if (def.corner === this.session.me && !this.spectator) vibrate(Math.round(18 + 45 * power))
    else if (att.corner === this.session.me && heavy && !this.spectator) vibrate(12)

    hud.hits(e.i, e.combo)
    if (e.counter) hud.pop(e.i, 'COUNTER!', 'counter')
    if (e.rocked) {
      hud.pop(def.corner, 'ROCKED!', 'rocked')
      audio.play('rocked')
      audio.play('roar', { gain: 0.7 })
    }
    this.hooks.crowd?.(0.45 + power * 0.4)
  }

  // A body hits the canvas.
  slam(x, z, speed) {
    const k = Math.min(1.4, speed / 4)
    audio.play('slam', { gain: 0.5 + k * 0.5 })
    this.effects.dust(x, z, 30 * k)
    p.set(x, 0.04, z)
    this.effects.ring(p, 1.6 * k + 0.6, '#ffffff', 0.4, true)
    this.cam.shake(0.05 * k, 0.35)
    vibrate(50)
    this.hooks.slam?.(k)
  }

  // The knockout: long freeze, slow motion, the world goes quiet, then the crowd erupts.
  finish(e) {
    const def = this.fighters[1 - e.i]
    const att = this.fighters[e.i]
    def.point(e.zone, p)
    att.freeze = def.freeze = 0.42
    this.koT = 0
    audio.play('knockout')
    if (this.replay) {
      att.freeze = def.freeze = 0.12
      this.slow = 0.25
      this.slowT = 1.4
      this.effects.flash(p, 1.6, '#ffffff', 0.12)
      this.effects.sweat(p, e.nx, e.nz, 1.5)
      def.fall(e, 1)
      return
    }
    audio.music(null, 0.5)
    audio.muffle(true)
    this.heart = 2.6
    this.beatT = 0.35
    this.effects.flash(p, 2.6, '#ffffff', 0.35)
    this.effects.ring(p, 2.4, '#ffffff', 0.7)
    this.effects.sparks(p, '#ffe2a8', 60, 7, 0.06, 0.9)
    this.effects.sweat(p, e.nx, e.nz, 1.5)
    this.cam.punch(e.nx, e.nz, 1.4)
    vibrate([60, 40, 120])
    this.slow = motionScale() < 1 ? 0.6 : 0.22
    this.slowT = 2.2
    def.fall?.(e, 1)
  }
  resume() {
    this.over = false
    this.koT = -1
    this.slow = 1
    this.slowT = 0
    this.heart = 0
    audio.muffle(false)
    audio.music('fight')
  }
}
export { ATTACK, DOWN, OUT, RISING, BODY, TICK_RATE }
