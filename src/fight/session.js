import { TICK_RATE } from '../shared/moves.js'
import { NO_INPUT, createFight, inPress, pushLog, step } from '../shared/sim.js'
import { createBot, think } from '../shared/bot.js'

// Where a fight's state comes from. Every session offers the same things to the picture:
//   update(dt, readInput) -> events, view(i) -> interpolated fighter, state, me.
// LocalSession runs the rules here, against a bot. (Online: net/onlineSession.js.)
const TICK = 1 / TICK_RATE
const FIELDS = ['x', 'z', 'fx', 'fz', 'vx', 'vz']

export class Interpolated {
  constructor() {
    this.prev = [{}, {}]
    this.views = [{}, {}]
    this.alpha = 0
  }
  remember(s) {
    this.held = s.stop > 0 // the coming tick is part of a hit freeze: no time passes in it
    for (let i = 0; i < 2; i++) for (const k of FIELDS) this.prev[i][k] = s.f[i][k]
  }
  view(s, i) {
    const f = s.f[i]
    const p = this.prev[i]
    const v = this.views[i]
    const a = this.alpha
    for (const k of FIELDS) v[k] = p[k] === undefined ? f[k] : p[k] + (f[k] - p[k]) * a
    const l = Math.hypot(v.fx, v.fz) || 1
    v.fx /= l
    v.fz /= l
    v.st = f.st
    v.t = this.held ? f.t : Math.max(0, f.t - 1 + a)
    v.hit = f.hit
    v.dur = f.dur
    v.move = f.move
    v.charge = f.charge
    v.heavy = f.heavy
    v.slow = f.slow
    v.zone = f.zone
    v.rocked = f.rocked
    v.sta = f.sta
    return v
  }
}

export class LocalSession extends Interpolated {
  constructor({ seed, modsA, modsB, bot, revives = 0, rounds }) {
    super()
    this.me = 0
    this.online = false
    this.state = createFight({ seed, modsA, modsB, revives, rounds })
    this.bot = createBot({ ...bot, seed: (seed * 31 + 7) | 0 })
    this.log = [] // every input the player gave, so the server can replay the fight
    this.acc = 0
    this.paused = false
    this.remember(this.state)
  }
  update(dt, readInput) {
    const ev = []
    if (this.paused) return ev
    this.acc = Math.min(this.acc + dt, 0.2)
    while (this.acc >= TICK) {
      this.acc -= TICK
      const input = readInput ? readInput() : NO_INPUT
      this.tick(input, ev)
    }
    this.alpha = this.acc / TICK
    return ev
  }
  tick(input, ev) {
    const s = this.state
    if (s.phase === 'over' && !inPress(input)) return
    this.remember(s)
    pushLog(this.log, input)
    ev.push(...step(s, input, think(this.bot, s, 1)))
  }
  dispose() {}
}
