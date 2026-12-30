import { Vector3 } from 'three'
import * as audio from './audio.js'
import * as P from './fight/poses.js'
import { Fight } from './fight/fight.js'
import { Recorder, ReplaySession } from './fight/replay.js'
import { setFightControls } from './fight/controls.js'
import { motionScale } from './fight/camera.js'
import { FLOOR } from './arena/arena.js'
import { tapeOf } from './ui/cards.js'

// Runs one match from the first camera shot to the result: walkouts, tape, face-off, the fight,
// knockout or judges, replay, winner. Everything around the fight can be skipped.
const v = new Vector3()
const SILENT = new Proxy({}, { get: () => () => {} })

export class Show {
  // parts: { stage, arena, cam, effects, fighters, referee, hud, cards, touchUi, keyPanel }
  constructor(parts) {
    Object.assign(this, parts)
    this.timers = []
    this.skipped = false
    this.fight = null
    this.recorder = new Recorder()
    this.each = null // runs every frame during a scene
    this.active = false
    this.token = 0
    this.hud.onRage = (on) => this.touchUi.rage(on)
  }

  // --- Time ---
  wait(sec) {
    if (this.skipped || !this.active) return Promise.resolve()
    return new Promise((done) => this.timers.push({ t: sec, done }))
  }
  skip() {
    this.skipped = true
    for (const t of this.timers.splice(0)) t.done()
  }
  // A group of shots the player can skip at once. ask: online, both players must agree.
  scene(ask) {
    this.skipped = false
    this.each = null
    this.cards.showSkip(ask ?? (() => this.skip()))
  }

  update(dt) {
    if (!this.active) return
    for (const t of [...this.timers]) {
      t.t -= dt
      if (t.t <= 0) {
        this.timers.splice(this.timers.indexOf(t), 1)
        t.done()
      }
    }
    const fighting = this.fight
    if (fighting) {
      fighting.update(dt)
      this.overCheck?.()
    } else {
      this.each?.(dt)
      const [a, b] = this.fighters
      a.update(dt, b)
      b.update(dt, a)
      if (this.referee.group.visible) this.referee.update(dt)
      this.effects.update(dt, this.stage.camera)
      this.cam.update(dt, a, b, this.match?.me === 1 ? -1 : 1)
    }
    this.arena.update(dt, this.stage.camera)
  }

  stop() {
    this.token++
    this.active = false
    for (const t of this.timers.splice(0)) t.done()
    this.fight = null
    this.overCheck?.()
    this.rising?.()
    this.onStop?.()
    setFightControls(false)
    this.touchUi.show(false)
    this.keyPanel.show(false)
    this.hud.hide()
    this.cards.showSkip(null)
    this.cards.clear()
    this.effects.clear()
    for (const f of [...this.fighters, this.referee]) f.reset()
    audio.muffle(false)
    audio.setTension(0)
  }

  // match: { people: [red, blue], me, session: () => session, full, note, online, spectator,
  //          ready?: () => Promise (online: wait for the other player), fx: [looks of both] }
  // Resolves with the final fight state, or null when the show was stopped.
  async run(match) {
    this.stop()
    const mine = ++this.token
    const gone = () => mine !== this.token
    this.active = true
    this.match = match
    this.stage.setScene(this.arena.scene)
    const [A, B] = this.fighters
    for (const f of [A, B, this.referee]) {
      f.y = 0
      f.setVisible(true)
    }
    const names = match.people.map((p) => p.name.toUpperCase())
    this.arena.screen([names[0], 'VS', names[1]], ['#ff6a60', '#ffffff', '#7fa8ff'])
    audio.crowdLevel(0.45)

    if (!match.late) {
      this.scene(match.onSkip)
      if (match.full) await this.intro(match)
      else await this.quickIntro(match)
      if (gone()) return null
      this.cards.clear()
      this.cards.showSkip(null)
    }
    if (match.ready) {
      if (match.online) this.hud.notice('')
      await match.ready()
      if (gone()) return null
    }

    // --- Fight ---
    this.skipped = false
    this.each = null
    this.cam.shot(null)
    this.effects.clear()
    this.effects.floorY = 0
    for (const f of [A, B, this.referee]) {
      f.reset()
      f.y = 0
      f.setVisible(true) // the show may have been skipped while someone was off screen
    }
    this.referee.x = 0
    this.referee.z = -2.4
    const session = match.session()
    this.session = session
    this.recorder.clear()
    const fight = new Fight({ session, fighters: this.fighters, effects: this.effects, camera: this.cam, hud: this.hud, referee: this.referee, spectator: match.spectator, recorder: this.recorder, hooks: this.hooks(match), inputFilter: (r) => this.inputFilter?.(r) ?? r })
    this.fight = fight
    this.hud.spectator = !!match.spectator
    this.hud.show(match.people.map((p) => p.name), match.me, match.people.map((p) => p.bot))
    if (session.state.phase === 'ready') {
      this.hud.message(`ROUND ${session.state.round}`, 'gold')
      audio.say(`Round ${session.state.round}`)
    }
    this.arena.mood('fight')
    this.arena.crowdBase(0.32)
    audio.music('fight')
    setFightControls(!match.spectator)
    this.touchUi.show(!match.spectator)
    this.keyPanel.show(!match.spectator)
    match.onStart?.(fight)

    for (;;) {
      await this.fightOver(fight)
      if (gone()) return null
      // Knocked out: the death screen, where "GET UP!" may carry the match on.
      const r = session.state.result
      if (match.fallen && !match.spectator && r.winner === 1 - match.me && (r.method === 'KO' || r.method === 'TKO') && (await match.fallen(fight))) {
        if (gone()) return null
        await new Promise((done) => (this.rising = done))
        if (gone()) return null
        continue
      }
      break
    }
    if (gone()) return null
    const state = session.state
    setFightControls(false)
    this.touchUi.show(false)
    this.keyPanel.show(false)
    this.hud.message('')
    match.onEnd?.(state)

    await this.outro(match, state)
    if (gone()) return null
    return state
  }

  fightOver(fight) {
    return new Promise((done) => {
      this.overCheck = () => {
        if (this.fight === fight && !(fight.over && fight.heart <= 0)) return
        this.overCheck = null
        done()
      }
    })
  }

  hooks(match) {
    return {
      crowd: (k) => this.arena.crowd(k * (this.crowdKnob ?? 1)),
      onEvent: (e) => {
        if (e.k === 'getUp' && e.revive) {
          this.rising?.()
          this.arena.mood('fight')
        }
        if (e.k === 'finish') {
          this.arena.flashes(1)
          this.arena.mood('ko')
          const fx = match.people[e.i].fx?.ko
          if (fx) this.burst(fx, this.fighters[1 - e.i])
        }
        match.onEvent?.(e)
      },
      slam: () => this.arena.flashes(0.8),
      cage: (x, z) => this.arena.rattle(x, z, 1),
      flash: () => this.arena.flashes(1),
    }
  }

  // Knockout effects from the shop.
  burst(fx, f) {
    v.set(f.cx, 1.1, f.cz)
    this.effects.burst(fx.fx, v, fx.color)
  }

  // --- Shots ---
  async intro(m) {
    const { arena, cam, cards } = this
    const [A, B] = this.fighters
    const k = motionScale() < 1 ? 0.35 : 1
    // Title: a sweep over the whole arena.
    this.referee.setVisible(false)
    A.setVisible(false)
    B.setVisible(false)
    arena.mood('title')
    arena.crowdBase(0.45)
    audio.music('walkout')
    cam.shot({ time: 3.4, fn: (u, p, l) => {
      const a = -0.9 + u * 1.1 * k
      p.set(Math.sin(a) * (19 - 5 * u), 9.5 - 4 * u, Math.cos(a) * (19 - 5 * u))
      l.set(0, 2.4, 0)
      return 52
    } })
    await this.wait(3.2)
    for (let i = 0; i < 2 && !this.skipped; i++) await this.walkout(m, i)
    await this.tape(m, 3.6)
    await this.faceOff(m, 2.4)
    for (let i = 0; i < 2 && !this.skipped; i++) await this.taunt(m, i)
  }
  // Under five seconds: tape, face-off, bell.
  async quickIntro(m) {
    audio.music('walkout')
    await this.tape(m, 2.3)
    await this.faceOff(m, 1.7)
  }

  async walkout(m, i) {
    const f = this.fighters[i]
    const s = i ? 1 : -1
    const fx = m.people[i].fx?.walkout
    this.arena.mood('walkout')
    this.arena.crowdBase(0.75)
    this.effects.floorY = FLOOR
    this.fighters[1 - i].setVisible(false)
    f.setVisible(true)
    f.reset()
    f.y = FLOOR
    this.cards.strap(m.people[i], i)
    this.arena.screen([m.people[i].name.toUpperCase()], [i ? '#7fa8ff' : '#ff6a60'])
    audio.play('roar', { gain: 0.6 })
    const walk = (from, speed) => {
      f.place(from, 0, -s, 0)
      f.walkSpeed = speed
      this.each = (dt) => {
        f.x += -s * speed * dt
        if (fx) this.effects.lane(fx.fx, f.x, dt, fx.color)
      }
    }
    // Out of the portal, seen from low in the lane.
    walk(s * 24.2, 2.4)
    this.cam.shot({ time: 2, fn: (u, p, l) => {
      p.set(f.x - s * 3.4, FLOOR + 0.75, 0.9 - u * 0.5)
      l.set(f.x, FLOOR + 1.25, 0)
      return this.stage.camera.aspect < 0.9 ? 68 : 42
    } })
    await this.wait(2)
    // Past the crowd, side on.
    walk(s * 14, 2.4)
    this.cam.shot({ time: 2.2, fn: (u, p, l) => {
      p.set(f.x - s * (2.1 - u * 0.6), FLOOR + 1.35, 1.75)
      l.set(f.x, FLOOR + 1.3, 0)
      return this.stage.camera.aspect < 0.9 ? 70 : 46
    } })
    await this.wait(2.1)
    this.each = null
    f.walkSpeed = 0
    f.y = 0
    this.effects.floorY = 0
  }

  stand(gap, pose) {
    const [A, B] = this.fighters
    A.setVisible(true)
    B.setVisible(true)
    for (const f of [A, B]) {
      f.y = 0
      f.walkSpeed = 0
    }
    A.place(-gap / 2, 0, 1, 0)
    B.place(gap / 2, 0, -1, 0)
    A.script = B.script = { pose, k: 8 }
  }

  async tape(m, time) {
    if (this.skipped) return
    const [A, B] = this.fighters
    this.arena.mood('fight')
    this.arena.crowdBase(0.4)
    this.referee.setVisible(false)
    this.stand(4, P.STAND)
    // Both turned toward us, with room for the card between them.
    A.place(-1.9, 0, 0.45, 0.9)
    B.place(1.9, 0, -0.45, 0.9)
    const portrait = this.stage.camera.aspect < 0.9
    this.cards.tape(tapeOf(m.people[0], m.people[0].profile), tapeOf(m.people[1], m.people[1].profile), m.note)
    this.arena.screen([m.people[0].name.toUpperCase(), 'VS', m.people[1].name.toUpperCase()], ['#ff6a60', '#ffffff', '#7fa8ff'])
    this.cam.shot({ time: time + 0.5, ease: false, from: { p: [0.25, 1.35, portrait ? 8.6 : 5.6], l: [0, portrait ? 0.1 : 0.95, 0], fov: portrait ? 44 : 40 }, to: { p: [-0.25, 1.3, portrait ? 8.2 : 5.3], l: [0, portrait ? 0.1 : 0.95, 0], fov: portrait ? 44 : 40 } })
    await this.wait(time)
  }
  async faceOff(m, time) {
    if (this.skipped) return
    this.stand(1.42, P.STARE)
    const R = this.referee
    R.setVisible(true)
    R.reset()
    R.place(0, -0.85, 0, 1)
    R.script = { pose: P.REF_PART, k: 8 }
    this.cards.versus(m.people[0], m.people[1])
    audio.play('ooh', { gain: 0.5 })
    this.cam.shot({ time: time + 0.3, fn: (u, p, l) => {
      const a = -0.35 + u * 0.7 * motionScale()
      p.set(Math.sin(a) * 3.2, 1.35, Math.cos(a) * 3.2)
      l.set(0, 1.28, 0)
      return this.stage.camera.aspect < 0.9 ? 52 : 38
    } })
    await this.wait(time)
  }
  async taunt(m, i) {
    if (this.skipped) return
    const f = this.fighters[i]
    const s = i ? 1 : -1
    const tall = this.stage.camera.aspect < 0.9
    this.referee.setVisible(false)
    this.fighters[1 - i].setVisible(false)
    f.setVisible(true)
    f.place(s * 1.9, 0, -s * 0.35, 0.94)
    f.script = { pose: P.TAUNT, k: 7 }
    this.cards.strap(m.people[i], i)
    this.arena.crowd(1)
    audio.play('cheer', { gain: 0.7 })
    this.cam.shot({ time: 1.6, ease: false, from: { p: [s * 1.4, 0.75, 2.7], l: [s * 1.9, 1.25, 0], fov: tall ? 66 : 46 }, to: { p: [s * 1.5, 0.75, 2.35], l: [s * 1.9, 1.3, 0], fov: tall ? 66 : 46 } })
    await this.wait(1.4)
    this.fighters[1 - i].setVisible(true)
  }

  async outro(m, state) {
    const { cards, cam } = this
    const r = state.result
    const [A, B] = this.fighters
    const ko = r.method === 'KO' || r.method === 'TKO'
    this.scene()
    audio.music('victory')
    this.arena.crowdBase(0.8)
    if (ko && this.recorder.finishAt > 0) {
      await this.wait(1.2)
      this.hud.hide()
      await this.replay(m, state)
    } else if (r.method === 'DEC' || r.method === 'DRAW') {
      await this.wait(0.8)
      this.hud.hide()
      cards.judges(state.cards, m.people[0], m.people[1])
      await this.wait(3.6)
    } else await this.wait(1)
    this.hud.hide()
    this.fight = null

    // Winner shot.
    if (!this.active) return
    this.scene()
    const w = r.winner
    this.arena.mood('win')
    this.effects.clear()
    A.reset(false)
    B.reset(false)
    this.stand(2.6, P.SAD)
    const R = this.referee
    R.setVisible(true)
    R.reset()
    const win = this.fighters[w]
    if (win) {
      this.fighters[1 - w].setVisible(false)
      win.place(w ? 0.5 : -0.5, 0, 0, 1)
      const pose = P[m.people[w].fx?.pose] ?? P.RAISE_R
      win.script = { pose, k: 7 }
      R.place(w ? -0.75 : 0.75, -0.25, 0, 1)
      R.script = { pose: w ? P.RAISE_L : P.RAISE_R, k: 7 }
      this.arena.screen(['WINNER', m.people[w].name.toUpperCase()], ['#ffcf4a', '#ffffff'])
      audio.say(`The winner, ${ko ? 'by knockout' : r.method === 'DEC' ? 'by decision' : ''}, ${m.people[w].name}`)
      audio.play('roar')
      this.effects.burst('confetti', v.set(0, 3.4, 0.4), '#ffcf4a')
    } else {
      this.stand(1.6, P.STAND)
      A.place(-0.8, 0, 0, 1)
      B.place(0.8, 0, 0, 1)
      R.place(0, -0.7, 0, 1)
      R.script = { pose: P.STAND, k: 7 }
    }
    this.arena.crowd(1)
    cards.winner(win ? m.people[w] : {}, w === 1 ? 1 : 0, r.method)
    let next = 0.5
    this.each = (dt) => {
      if (win && (next -= dt) < 0) {
        next = 0.55
        this.effects.burst('confetti', v.set((Math.random() - 0.5) * 4, 3.6, Math.random()), '#ffcf4a', 0.35)
      }
    }
    const wide = this.stage.camera.aspect < 0.9 ? 1.35 : 1
    cam.shot({ time: 30, ease: false, fn: (u, p, l) => {
      const a = Math.sin(u * 30 * 0.25) * 0.25 * motionScale()
      p.set(Math.sin(a) * 3.6 * wide, 1.0, Math.cos(a) * 3.6 * wide)
      l.set(0, 1.35, 0)
      return 42
    } })
    await this.wait(3.4)
    cards.showSkip(null)
  }

  // The knockout again, from two angles, then the body on the canvas.
  async replay(m, state) {
    const [A, B] = this.fighters
    const loser = this.fighters[1 - state.result.winner]
    const winner = this.fighters[state.result.winner]
    this.cards.replayBars()
    const angles = [
      (u, p, l) => {
        const side = loser.x > winner.x ? 1 : -1
        p.set(loser.cx - side * 0.5, 0.5, loser.cz + 2.9 - u * 0.4)
        l.set((loser.cx + winner.cx) / 2, 1.15, loser.cz)
        return 46
      },
      (u, p, l) => {
        const dx = winner.x - loser.x
        const dz = winner.z - loser.z
        const d = Math.hypot(dx, dz) || 1
        p.set(winner.x + (dx / d) * 1.7 + (dz / d) * 1.1, 2.1 + u * 0.7, winner.z + (dz / d) * 1.7 - (dx / d) * 1.1)
        l.set(loser.cx, 0.9, loser.cz)
        return 50
      },
    ]
    for (let i = 0; i < 2 && !this.skipped; i++) {
      for (const f of [A, B]) f.reset(false)
      this.effects.clear()
      const session = new ReplaySession(this.recorder, state, m.me, i ? 0.7 : 1.1)
      this.fight = new Fight({ session, fighters: this.fighters, effects: this.effects, camera: this.cam, hud: SILENT, referee: null, spectator: true, replay: true })
      this.referee.setVisible(false)
      this.cam.shot({ time: 6, fn: angles[i], ease: false })
      await this.wait(i ? 3.4 : 2.7)
    }
    this.fight = null
    this.cards.clear()
  }
}
