import { TICK_RATE } from '../shared/moves.js'
import { DIVISIONS, divisionOf } from '../shared/progress.js'
import { play } from '../audio.js'
import { button, countUp, el, esc, money } from './dom.js'

// Everything the match show writes on screen: name straps, tale of the tape, judges, winner,
// replay bars, results and level up.
export const METHOD = { KO: 'BY KNOCKOUT', TKO: 'BY BODY SHOT', DEC: 'BY DECISION', DRAW: 'DRAW', FORFEIT: 'BY FORFEIT' }
const time = (ticks) => {
  const s = Math.floor(ticks / TICK_RATE)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const pic = (p) => (p.pfp ? `<img src="${esc(p.pfp)}" alt="" referrerpolicy="no-referrer">` : '')

export class Cards {
  constructor(root) {
    this.root = el('div', 'cards')
    root.append(this.root)
    this.skipBtn = button('Skip', 'skip hidden', () => this.onSkip?.())
    this.root.append(this.skipBtn)
  }
  clear() {
    for (const n of [...this.root.children]) if (n !== this.skipBtn) n.remove()
  }
  showSkip(fn, label = 'Skip') {
    this.onSkip = fn
    this.skipBtn.firstChild.textContent = label
    this.skipBtn.classList.toggle('hidden', !fn)
  }
  add(cls, html) {
    const n = el('div', cls, html)
    this.root.append(n)
    return n
  }

  // Walkout strap: corner colour, name, nickname.
  strap(p, corner) {
    this.clear()
    this.add(`strap ${corner ? 'blue' : 'red'}`, `${pic(p)}<div><small>${corner ? 'BLUE' : 'RED'} CORNER${p.bot ? ' · BOT' : ''}</small><b>${esc(p.name)}</b>${p.nick ? `<i>“${esc(p.nick)}”</i>` : ''}</div>`)
    play('swishHeavy')
  }
  tape(a, b, note) {
    this.clear()
    const row = (k, x, y) => `<tr><td>${esc(x)}</td><th>${k}</th><td>${esc(y)}</td></tr>`
    this.add('tape', `<h3>${esc(note || 'TALE OF THE TAPE')}</h3><div class="who"><span class="red">${pic(a)}${esc(a.name)}</span><em>VS</em><span class="blue">${pic(b)}${esc(b.name)}</span></div>
      <table>${row('RECORD', a.record, b.record)}${row('AGE', a.age, b.age)}${row('HEIGHT', `${a.height} cm`, `${b.height} cm`)}${row('WEIGHT', `${a.weight} kg`, `${b.weight} kg`)}${row('REACH', `${a.reach} cm`, `${b.reach} cm`)}</table>`)
    play('swishHeavy')
  }
  versus(a, b) {
    this.clear()
    this.add('versus', `<b class="red">${esc(a.name)}</b><em>VS</em><b class="blue">${esc(b.name)}</b>`)
  }
  judges(cards, a, b) {
    this.clear()
    const rows = [0, 1, 2].map((j) => {
      const t = cards.reduce((n, c) => [n[0] + c[j][0], n[1] + c[j][1]], [0, 0])
      return `<div class="j" style="animation-delay:${0.35 + j * 0.65}s"><small>JUDGE ${j + 1}</small><b class="${t[0] >= t[1] ? 'w' : ''}">${t[0]}</b><i>-</i><b class="${t[1] >= t[0] ? 'w' : ''}">${t[1]}</b></div>`
    })
    this.add('judges', `<h3>JUDGES’ SCORECARDS</h3><div class="who"><span class="red">${esc(a.name)}</span><span class="blue">${esc(b.name)}</span></div>${rows.join('')}`)
  }
  replayBars() {
    this.clear()
    this.add('letterbox', '<span>REPLAY</span>')
  }
  winner(p, corner, method) {
    this.clear()
    this.add(`winner ${corner ? 'blue' : 'red'}`, `${pic(p)}<small>${method === 'DRAW' ? '' : 'WINNER'}</small><b>${method === 'DRAW' ? 'IT’S A DRAW' : esc(p.name)}</b><i>${METHOD[method]}</i>`)
  }

  // res: settleFight's answer (or null while the server is thinking / nothing was earned).
  results({ state, me, people, res, note, buttons }) {
    this.clear()
    const f = state.f[me].s
    const o = state.f[1 - me].s
    const w = state.result.winner
    const head = w < 0 ? 'DRAW' : w === me ? 'YOU WIN' : 'YOU LOSE'
    const pct = (s) => (s.thrown ? Math.round((s.landed / s.thrown) * 100) : 0)
    const rows = [
      ['Strikes landed', f.landed, o.landed], ['Accuracy', pct(f), pct(o), '%'], ['Damage', f.dmg, o.dmg], ['Knockdowns', f.kd, o.kd], ['Counters', f.counters, o.counters],
      ['Perfect blocks', f.perfect, o.perfect], ['Times rocked', o.rocked, f.rocked], ['Best combo', f.best, o.best],
    ]
    const n = this.add(`results ${w === me ? 'win' : w < 0 ? 'draw' : 'lose'}`, `
      <header><h2>${head}</h2><p>${METHOD[state.result.method]} · ROUND ${state.result.round} · ${time(state.result.time)}</p></header>
      <div class="cols"><section class="stats"><div class="who"><span class="${me ? 'blue' : 'red'}">${esc(people[me].name)}</span><span class="${me ? 'red' : 'blue'}">${esc(people[1 - me].name)}</span></div>
      ${rows.map(([k, x, y, u = '']) => `<div class="row"><b class="${x > y ? 'hi' : ''}">${Math.round(x)}${u}</b><span>${k}<i><u style="width:${(x / (x + y || 1)) * 100}%"></u></i></span><b class="${y > x ? 'hi' : ''}">${Math.round(y)}${u}</b></div>`).join('')}</section>
      <section class="earn"><div class="lines"></div><div class="total"><span>CASH</span><b>$0</b></div><div class="xp"><div><span>LEVEL <b class="lv">1</b></span><span class="gain"></span></div><i><u></u></i></div><div class="more"></div><p class="note"></p></section></div><footer></footer>`)
    n.querySelector('.note').textContent = note ?? ''
    n.querySelector('footer').append(...buttons)
    this.fill(n, res)
    return n
  }
  // Fills in the reward side, now or when the server's answer arrives.
  fill(n, res) {
    if (!res) return
    if (res.share < 1) n.querySelector('.note').textContent = 'You two fought a lot today: less Cash and XP until tomorrow.'
    const lines = n.querySelector('.lines')
    lines.innerHTML = res.lines.map((l, i) => `<div style="animation-delay:${0.15 + i * 0.16}s"><span>${esc(l.label)}</span><b>+${money(l.cash)}</b></div>`).join('')
    countUp(n.querySelector('.total b'), res.cash, { time: 700 + res.lines.length * 160, format: money, sound: 'coin' })
    n.querySelector('.gain').textContent = `+${res.xp} XP${res.doubleXp ? ` · 2x${res.doubleXp.left ? `, ${res.doubleXp.left} left today` : ''}` : ''}`
    const more = []
    if (res.rank) {
      const d = DIVISIONS[divisionOf(res.rank.to)]
      const gain = res.rank.to - res.rank.from
      more.push(`<p style="--k:${d.color}"><b>${d.name}</b> ${res.rank.to} points <em>${gain >= 0 ? '+' : ''}${gain}</em></p>`)
    }
    if (res.better) more.push(`<p class="better"><b>Better than usual</b> ${esc(res.better)}</p>`)
    n.querySelector('.more').innerHTML = more.join('')
    const lv = n.querySelector('.lv')
    const bar = n.querySelector('.xp u')
    lv.textContent = res.before.level
    bar.style.width = `${(res.before.into / res.before.need) * 100}%`
    const up = res.after.level > res.before.level
    setTimeout(() => (bar.style.width = up ? '100%' : `${(res.after.into / res.after.need) * 100}%`), 500)
    if (up) {
      setTimeout(() => {
        bar.style.transition = 'none'
        bar.style.width = '0%'
        lv.textContent = res.after.level
        void bar.offsetWidth
        bar.style.transition = ''
        bar.style.width = `${(res.after.into / res.after.need) * 100}%`
        play('levelUp', { gain: 0.6 })
      }, 1500)
    }
  }

  // One full-screen reveal; resolves when the player continues.
  levelUp(level, reward, extra = '') {
    return new Promise((done) => {
      const n = this.add('levelup', `<div class="rays"></div><small>${extra || 'LEVEL UP!'}</small><h2>${esc(level)}</h2><div class="gifts">${reward.cash ? `<div><b>+${money(reward.cash)}</b><span>Cash</span></div>` : ''}${reward.crates ? `<div><b>+${reward.crates} Crate${reward.crates > 1 ? 's' : ''}</b><span>Open it in the lobby</span></div>` : ''}${reward.item ? `<div><b>${esc(reward.item)}</b><span>Yours to wear</span></div>` : ''}</div>`)
      n.append(button('Continue', 'gold big', () => {
        n.remove()
        done()
      }))
      play('levelUp')
    })
  }
}

// Career numbers for the tape: a real player's body is their own, so it gets honest invented stats.
export function tapeOf(p, profile) {
  if (p.fighter) {
    const f = p.fighter
    return { ...p, record: f.record, age: f.age, height: f.height, weight: f.weight, reach: f.reach }
  }
  const wins = p.wins ?? profile?.wins ?? 0
  const losses = p.losses ?? profile?.losses ?? 0
  return { ...p, record: `${wins}-${losses}`, age: 21, height: 180, weight: 77, reach: 182 }
}
