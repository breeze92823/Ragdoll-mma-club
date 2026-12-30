// The knockout replay: the last seconds of the picture (not the rules) in a fixed ring of frames.
const FRAMES = 200
const KEYS = ['x', 'z', 'fx', 'fz', 'vx', 'vz', 'st', 't', 'dur', 'move', 'hit', 'charge', 'heavy', 'slow', 'zone', 'rocked', 'sta']
const blank = () => Object.fromEntries(KEYS.map((k) => [k, 0]))

export class Recorder {
  constructor() {
    this.frames = Array.from({ length: FRAMES }, () => ({ time: 0, v: [blank(), blank()], ev: [] }))
    this.clear()
  }
  clear() {
    this.n = 0
    this.time = 0
    this.last = -1
    this.finishAt = -1
    for (const f of this.frames) f.ev.length = 0
  }
  capture(dt, views, events) {
    this.time += dt
    const same = this.time - this.last < 1 / 62
    if (!same || !this.n) {
      const f = this.frames[this.n % FRAMES]
      this.n++
      this.last = f.time = this.time
      f.ev.length = 0
      for (let i = 0; i < 2; i++) for (const k of KEYS) f.v[i][k] = views[i][k]
    }
    const f = this.frames[(this.n - 1) % FRAMES]
    for (const e of events) {
      f.ev.push(e)
      if (e.k === 'finish') this.finishAt = f.time
    }
  }
}

// Plays the recording like any other session (see fight/session.js).
export class ReplaySession {
  constructor(rec, state, me, before = 1.35) {
    this.me = me
    this.rec = rec
    this.state = { ...state, phase: 'fight', result: null }
    this.count = Math.min(rec.n, FRAMES)
    this.first = rec.n - this.count
    this.at = 0
    while (this.at < this.count - 1 && this.frame(this.at).time < rec.finishAt - before) this.at++
    this.clock = this.frame(this.at).time
    this.shown = false
  }
  frame(i) {
    return this.rec.frames[(this.first + i) % FRAMES]
  }
  update(dt) {
    const ev = []
    this.clock += dt
    if (!this.shown) {
      this.shown = true
      return ev
    }
    while (this.at < this.count - 1 && this.frame(this.at + 1).time <= this.clock) {
      this.at++
      for (const e of this.frame(this.at).ev) if (e.k !== 'over' && e.k !== 'tenSeconds') ev.push(e)
    }
    return ev
  }
  view(_s, i) {
    return this.frame(this.at).v[i]
  }
}
