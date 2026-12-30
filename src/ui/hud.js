import { RULES, TICK_RATE } from '../shared/moves.js'
import { DOWN, tapsNeeded } from '../shared/sim.js'
import { el, esc } from './dom.js'
import { cap, touching } from './keys.js'
import { play } from '../audio.js'

// The fight HUD. Three health bars (head and body end the fight at zero, legs put you down), each
// with the last hit draining behind it in white; under them the thin gold stamina bar and the rage
// meter. The body silhouette shows the same health in green, yellow and red. Pop-ups stay at the
// sides, and only "FINISH THEM!" may use the top. Your side is always on the left.
const BODY_SVG = `<svg viewBox="0 0 44 64" aria-hidden="true">
<path class="z0" d="M15 2h14v13H15z"/><path class="z1" d="M12 17h20v20H12zM4 17h6v18H4zM34 17h6v18h-6z"/><path class="z2" d="M12 39h9v23h-9zM23 39h9v23h-9z"/></svg>`
const ZONE_NAMES = ['HEAD', 'BODY', 'LEGS']
const hue = (hp) => (hp > 60 ? '#35c759' : hp > 30 ? '#ffc21a' : '#ff3024')

export class Hud {
  constructor(root) {
    this.el = el('div', 'hud hidden')
    this.sides = ['l', 'r'].map((s) => {
      const side = el('div', `hud-side ${s}`)
      side.innerHTML = `<div class="sil">${BODY_SVG}</div><div class="bars">${ZONE_NAMES.map((n, z) => `<div class="hp h${z}"><b>${n}</b><i><s></s><u></u></i></div>`).join('')}<div class="sta"><u></u></div><div class="fury"><u></u><span></span></div></div>`
      return { el: side, sil: [0, 1, 2].map((z) => side.querySelector(`.z${z}`)), bars: [0, 1, 2].map((z) => side.querySelector(`.h${z}`)), rage: side.querySelector('.fury'), r: -1, sta: side.querySelector('.sta u'), staBox: side.querySelector('.sta'), hp: [-1, -1, -1], s: -1 }
    })
    this.mid = el('div', 'hud-mid', '<div class="nm a"></div><div class="clock"><b></b><small></small></div><div class="nm b"></div>')
    this.names = [this.mid.querySelector('.a'), this.mid.querySelector('.b')]
    this.clock = this.mid.querySelector('.clock b')
    this.roundEl = this.mid.querySelector('.clock small')
    const bar = el('div', 'hud-bar')
    bar.append(this.sides[0].el, this.mid, this.sides[1].el)
    this.pops = ['l', 'r'].map((s) => el('div', `pops ${s}`))
    this.combo = ['l', 'r'].map((s) => el('div', `combo ${s}`))
    this.says = ['l', 'r'].map((s) => el('div', `says ${s}`))
    this.big = el('div', 'big-msg')
    this.tap = el('div', 'tap hidden', '<b>GET UP!</b><span>TAP FAST</span><i><u></u></i><em></em>')
    this.finish = el('div', 'finish hidden', '<b></b><i><u></u></i>')
    this.note = el('div', 'net-note hidden')
    this.onRage = null // the meter of this player is full, or no longer
    this.el.append(bar, ...this.says, ...this.pops, ...this.combo, this.big, this.finish, this.tap, this.note)
    root.append(this.el)
    this.pool = this.pops.map((p) => Array.from({ length: 4 }, () => {
      const n = el('div', 'pop')
      p.append(n)
      return n
    }))
    this.next = [0, 0]
    this.comboT = [0, 0]
  }

  // names/pics in corner order; me = which corner is this player's (left on screen).
  show(names, me = 0, bots = [false, false]) {
    this.me = me
    this.el.classList.remove('hidden')
    for (let side = 0; side < 2; side++) {
      const corner = side === 0 ? me : 1 - me
      this.names[side].innerHTML = `${esc(names[corner])}${bots[corner] ? '<em>BOT</em>' : ''}`
      this.names[side].dataset.corner = corner ? 'blue' : 'red'
      this.sides[side].el.dataset.corner = corner ? 'blue' : 'red'
      this.sides[side].hp.fill(-1)
      this.sides[side].r = -1
      this.combo[side].textContent = ''
    }
    this.message('')
    this.setRage(false)
  }
  setRage(on) {
    this.raging = on
    this.onRage?.(on)
  }
  hide() {
    this.setRage(false)
    this.finish.classList.add('hidden')
    this.finishing = ''
    this.el.classList.add('hidden')
  }

  update(s, dt) {
    const secs = Math.max(0, Math.ceil(s.clock / TICK_RATE))
    if (secs !== this.secs || s.round !== this.round) {
      this.secs = secs
      this.round = s.round
      this.clock.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
      this.clock.classList.toggle('hot', secs <= 10)
      this.roundEl.textContent = `ROUND ${s.round}`
    }
    for (let side = 0; side < 2; side++) {
      const f = s.f[side === 0 ? this.me : 1 - this.me]
      const u = this.sides[side]
      for (let z = 0; z < 3; z++) {
        const hp = Math.round(f.hp[z])
        if (hp === u.hp[z]) continue
        const hit = u.hp[z] >= 0 && hp < u.hp[z]
        u.hp[z] = hp
        u.sil[z].style.fill = hue(hp)
        const bar = u.bars[z]
        bar.style.setProperty('--hp', hp / 100)
        bar.style.setProperty('--k', hue(hp))
        bar.classList.toggle('low', hp <= 30)
        if (hit) {
          bar.classList.remove('hit')
          void bar.offsetWidth
          bar.classList.add('hit')
        }
      }
      const rage = Math.round(f.rage)
      if (rage !== u.r) {
        u.r = rage
        const full = rage >= RULES.rageMax
        u.rage.firstChild.style.transform = `scaleX(${rage / 100})`
        u.rage.classList.toggle('full', full)
        const mine = side === 0 && !this.spectator
        u.rage.lastChild.innerHTML = full ? (mine && !touching() ? `RAGE ${cap('rage')}` : 'RAGE') : ''
        if (mine && full !== this.raging) {
          this.setRage(full)
          if (full) play('rageReady')
        }
      }
      const sta = Math.round(f.sta)
      if (sta !== u.s) {
        u.s = sta
        u.sta.style.transform = `scaleX(${sta / 100})`
        u.staBox.classList.toggle('low', sta < 30)
      }
      if (this.comboT[side] > 0 && (this.comboT[side] -= dt) <= 0) this.combo[side].classList.remove('on')
    }
    const mine = s.f[this.me]
    // The moment to end it, or to survive.
    const foe = s.f[1 - this.me]
    const which = s.phase !== 'fight' ? '' : foe.rocked > 0 ? 'go' : mine.rocked > 0 && !this.spectator ? 'hold' : ''
    if (which !== this.finishing) {
      this.finishing = which
      this.finish.className = `finish ${which || 'hidden'}`
      this.finish.firstChild.textContent = which === 'go' ? 'FINISH THEM!' : 'BLOCK OR DODGE!'
    }
    if (which) this.finish.lastChild.firstChild.style.transform = `scaleX(${(which === 'go' ? foe : mine).rocked / RULES.rockedTicks})`
    const down = s.phase === 'count' && mine.st === DOWN && !this.spectator
    if (down !== this.downShown) {
      this.downShown = down
      this.tap.classList.toggle('hidden', !down)
    }
    if (down) {
      this.tap.querySelector('u').style.transform = `scaleX(${Math.min(1, mine.up / tapsNeeded(mine))})`
      const c = String(s.count || '')
      if (this.tapCount !== c) this.tap.querySelector('em').textContent = this.tapCount = c
    }
  }

  sideOf(corner) {
    return corner === this.me ? 0 : 1
  }
  pop(corner, text, kind = '') {
    const s = this.sideOf(corner)
    const n = this.pool[s][(this.next[s] = (this.next[s] + 1) % 4)]
    n.textContent = text
    n.className = `pop ${kind}`
    void n.offsetWidth // restart the animation
    n.classList.add('go')
  }
  hits(corner, n) {
    if (n < 2) return
    const s = this.sideOf(corner)
    this.combo[s].innerHTML = `<b>${n}</b> HITS`
    this.combo[s].classList.remove('on')
    void this.combo[s].offsetWidth
    this.combo[s].classList.add('on')
    this.comboT[s] = 1.3
  }
  // What a fighter says, at their side of the screen and never over the fight.
  chat(corner, text) {
    const s = this.sideOf(corner)
    this.says[s].textContent = text
    this.says[s].classList.remove('on')
    void this.says[s].offsetWidth
    this.says[s].classList.add('on')
  }
  // Large text in the upper part of the screen, only while nobody is trading.
  message(text, kind = '') {
    this.big.className = `big-msg ${kind}`
    this.big.textContent = text
    if (text) {
      void this.big.offsetWidth
      this.big.classList.add('go')
    }
  }
  notice(text) {
    this.note.textContent = text
    this.note.classList.toggle('hidden', !text)
  }
}
