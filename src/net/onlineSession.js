import { RULES, TICK_RATE } from '../shared/moves.js'
import { ATTACK, DODGING, HURT, NO_INPUT, createFight, step } from '../shared/sim.js'
import { unpackState } from '../shared/pack.js'
import { Interpolated } from '../fight/session.js'
import { net } from './net.js'

// An online fight as the picture sees it (same interface as fight/session.js).
//  - The server's state is the truth: `state` is always its newest snapshot.
//  - Your own fighter is shown ahead of it: the same rules run here on your not yet confirmed
//    inputs, so moves start the moment you press. Corrections are blended, not jumped.
//  - The opponent is shown from the snapshots, carried forward a little between them.
//  - Your own landed hits play at once; the server's report of the same strike is then skipped.
const TICK = 1 / TICK_RATE
const OWN = new Set(['swing', 'hit', 'blocked', 'miss', 'guardBreak', 'charge', 'power', 'dodge', 'rage'])
const ONCE = new Set(['swing', 'charge', 'power', 'dodge', 'rage'])
const CONTACT = new Set(['hit', 'blocked', 'guardBreak', 'perfect', 'slip', 'miss'])

export class OnlineSession extends Interpolated {
  // info: the server's `matched` or `watch` message; me: corner, or 0 for a spectator
  constructor(info, me, spectator = false) {
    super()
    this.id = info.fight
    this.me = me
    this.spectator = spectator
    this.online = true
    this.mods = { modsA: info.mods[0], modsB: info.mods[1] }
    this.state = createFight(this.mods)
    this.mine = createFight(this.mods) // predicted
    this.pending = [] // inputs the server has not used yet: { n, input }
    this.n = info.ack ?? 0
    this.outbox = []
    this.queue = [] // events to show
    this.seen = new Set()
    this.acc = 0
    this.since = 0 // ticks since the newest snapshot
    this.err = [{ x: 0, z: 0 }, { x: 0, z: 0 }]
    this.live = false
    if (info.snap) this.snap(info.snap)
    this.remember(this.mine)
  }
  key(e) {
    return CONTACT.has(e.k) ? `c${e.k === 'perfect' || e.k === 'slip' ? 1 - e.i : e.i}:${e.id}` : ONCE.has(e.k) ? `${e.k}${e.i}:${e.id}` : ''
  }

  snap(m) {
    if (m.f !== this.id) return
    const first = !this.live
    this.live = true
    const before = first ? null : [this.where(0), this.where(1)]
    unpackState(m.s, this.state)
    this.since = 0
    if (!this.spectator) {
      const ack = m.a[this.me]
      while (this.pending.length && this.pending[0].n <= ack) this.pending.shift()
      if (this.pending.length > 20) this.pending.splice(0, this.pending.length - 20)
      // Run the unconfirmed inputs again on top of the truth.
      unpackState(m.s, this.mine)
      for (const p of this.pending) this.predict(p.input)
    } else unpackState(m.s, this.mine)
    for (const e of m.e) {
      const k = this.key(e)
      if (k && this.seen.has(k)) continue
      if (k) this.seen.add(k)
      this.queue.push(e)
    }
    if (this.seen.size > 300) this.seen = new Set([...this.seen].slice(-120))
    if (first) {
      this.remember(this.mine)
      return
    }
    this.remember(this.mine)
    // Keep drawing from where each fighter was, and let the difference fade.
    for (let i = 0; i < 2; i++) {
      const now = this.where(i)
      const e = this.err[i]
      e.x += before[i].x - now.x
      e.z += before[i].z - now.z
      if (Math.hypot(e.x, e.z) > 1.5) e.x = e.z = 0 // a reset or a new round: just go there
    }
  }
  predict(input) {
    const s = this.mine
    if (s.phase === 'over' || s.phase === 'break') return []
    const foe = NO_INPUT
    return this.me === 0 ? step(s, input, foe) : step(s, foe, input)
  }
  // Ticks to carry the newest snapshot forward: none while a hit freeze holds both fighters.
  ahead(alpha = 0) {
    return Math.max(0, Math.min(4, this.since + alpha) - this.state.stop)
  }
  where(i) {
    const own = !this.spectator && i === this.me
    const f = (own ? this.mine : this.state).f[i]
    if (own) return { x: f.x, z: f.z }
    const t = this.ahead() * TICK
    return { x: f.x + (f.vx + f.kx) * t, z: f.z + (f.vz + f.kz) * t }
  }

  // Counts inputs from what the server has after a reconnect.
  resync(info) {
    this.pending.length = 0
    this.outbox.length = 0
    this.n = info.ack
    this.live = false
    this.snap(info.snap)
  }

  update(dt, readInput) {
    this.acc = Math.min(this.acc + dt, 0.2)
    while (this.acc >= TICK) {
      this.acc -= TICK
      this.since++
      if (this.spectator || !this.live || this.state.phase === 'over') continue
      const input = readInput ? readInput() : NO_INPUT
      this.n++
      this.pending.push({ n: this.n, input })
      this.outbox.push(input)
      net.send('i', [this.n - this.outbox.length + 1, this.outbox.splice(0), this.state.tick])
      if (this.pending.length > 25) continue // the connection hangs: do not run away from the server
      this.remember(this.mine)
      for (const e of this.predict(input)) {
        if (e.i !== this.me || !OWN.has(e.k)) continue
        const k = this.key(e)
        if (this.seen.has(k)) continue
        this.seen.add(k)
        this.queue.push(e)
      }
    }
    this.alpha = this.acc / TICK
    const fade = Math.exp(-dt * 11)
    for (const e of this.err) {
      e.x *= fade
      e.z *= fade
    }
    return this.queue.splice(0)
  }

  view(_s, i) {
    const own = !this.spectator && i === this.me
    const v = super.view(this.mine, i)
    if (!own) {
      const f = this.state.f[i]
      const at = this.where(i)
      Object.assign(v, { x: at.x, z: at.z, fx: f.fx, fz: f.fz, vx: f.vx, vz: f.vz, st: f.st, move: f.move, hit: f.hit, charge: f.charge, heavy: f.heavy, slow: f.slow, zone: f.zone, dur: f.dur, rocked: f.rocked, sta: f.sta })
      v.t = f.t + this.ahead(this.alpha)
    } else {
      // Whether I am hurt, down or out is only ever the server's word.
      const f = this.state.f[i]
      if (f.st >= HURT && f.st !== DODGING && v.st !== ATTACK && v.st !== DODGING) Object.assign(v, { st: f.st, t: f.t + this.ahead(this.alpha), dur: f.dur })
      v.rocked = f.rocked
    }
    v.x += this.err[i].x
    v.z += this.err[i].z
    // Prediction and snapshots may disagree by a step: never draw one body inside the other.
    const o = this.where(1 - i)
    const dx = v.x - (o.x + this.err[1 - i].x)
    const dz = v.z - (o.z + this.err[1 - i].z)
    const d = Math.hypot(dx, dz)
    if (d < RULES.minGap * 0.9 && d > 0.01) {
      const k = (RULES.minGap * 0.9 - d) / d / 2
      v.x += dx * k
      v.z += dz * k
    }
    return v
  }
  // The final word from the server.
  finish(state) {
    this.state = state
    if (!this.queueHas('over')) this.queue.push({ k: 'over', winner: state.result.winner, method: state.result.method })
  }
  queueHas(k) {
    return this.queue.some((e) => e.k === k) || this.toldOver
  }
  dispose() {}
}
