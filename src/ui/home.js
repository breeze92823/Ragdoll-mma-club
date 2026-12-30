import { store } from '../store.js'
import { play } from '../audio.js'
import * as bloxity from '../bloxity.js'
import { CUP, DAILY, FIRST_WIN, PASS, PASS_STEP, UPGRADES, levelOf, inCup, passTier, utcDay } from '../shared/economy.js'
import { ART, FACE, ICONS, LOGO, coin } from './art.js'
import { LADDER } from '../shared/ladder.js'
import { BACK, DIVISIONS, PRESTIGE, divisionOf, isBack } from '../shared/progress.js'
import { button, countUp, el, esc, money } from './dom.js'

// The main menu around the 3D fighter, the Daily Rewards window, and the coins that fly to the
// player's Cash. Everything animates with transform and opacity only, so the browser never has to
// lay the page out again while the arena is drawn behind it.
const still = matchMedia('(prefers-reduced-motion: reduce)')
const DAY = 86_400_000
export const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const two = (n) => String(n).padStart(2, '0')
  return s >= 3600 ? `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}
export const untilTomorrow = () => DAY - (Date.now() % DAY)
export const face = (pfp) => `<i class="face">${pfp ? `<img src="${esc(pfp)}" alt="" referrerpolicy="no-referrer">` : FACE}</i>`
export const dailyReady = (p) => p.dailyClaimed.length < p.dailyDay
export const spinReady = (p) => p.spins > 0 || Date.now() >= p.spinAt

// A slanted, glowing button. `i` raises the hover note a little from button to button.
export function plate(cls, html, fn, i = 0) {
  return button(html, `plate ${cls}`, fn, { sound: 'select', hover: { gain: 1.6, rate: 0.86 + i * 0.07 } })
}

// What to do next, one thing at a time: { text, sub, done 0..1, go: a name in Home's `on` }.
export function nextGoal(p) {
  if (inCup(p)) return { text: 'Rookie Cup', sub: p.cup === CUP.length - 1 ? 'Win the final' : `Fight ${p.cup + 1} of ${CUP.length}`, done: p.cup / CUP.length, go: 'fight' }
  if (isBack(p, utcDay(Date.now())) && !p.backClaimed.includes('mission')) return { text: 'Welcome back!', sub: p.backFights >= BACK.fights || !p.backClaimed.includes('gift') ? 'Your gift is waiting' : `Finish ${BACK.fights - p.backFights} more: ${what(BACK.mission)}`, done: Math.min(1, p.backFights / BACK.fights), go: p.backClaimed.includes('gift') && p.backFights < BACK.fights ? 'fight' : 'missions' }
  if (Object.keys(UPGRADES).every((u) => !p.up[u])) return { text: 'Train your first skill', sub: 'In Fighter, under Training', done: 0, go: 'fighter' }
  if (!p.firstWin) return { text: 'Beat another player online', sub: p.onlineWins ? 'Claim your reward' : what(FIRST_WIN), done: Math.min(1, p.onlineWins), go: p.onlineWins ? 'missions' : 'fight' }
  if (p.step < LADDER.length) return { text: `Beat ${LADDER[p.step].name}`, sub: `Career fight ${p.step + 1} of ${LADDER.length}`, done: p.step / LADDER.length, go: 'career' }
  if (p.prestige < PRESTIGE.length) return { text: 'Go for prestige', sub: PRESTIGE[p.prestige].name, done: 1, go: 'career' }
  const next = DIVISIONS[divisionOf(p.rp) + 1]
  return next ? { text: `Reach ${next.name}`, sub: `${next.from - p.rp} points to go`, done: p.rp / next.from, go: 'ranked' } : null
}
// Tomorrow's daily reward, once today's has been taken.
export function tomorrow(p) {
  if (dailyReady(p)) return ''
  const day = p.dailyDay % DAILY.length
  return `Tomorrow: ${what(DAILY[day])}`
}

export class Home {
  // on: { fight(), career, fighter, missions, gym, learn, shop, pass, daily, spin }
  constructor(root, on) {
    this.on = on
    this.el = el('div', 'hub hidden')
    this.left = el('div', 'hub-l', LOGO)
    const nav = el('nav', 'hub-nav')
    this.dots = {}
    const add = (id, name, icon, i, parent = nav) => {
      const b = plate(`p-${id}`, `${icon}<b>${name}</b>`, () => on[id](), i)
      this.dots[id] = el('i', 'dot hidden')
      b.append(this.dots[id])
      b.style.setProperty('--i', i)
      parent.append(b)
      return b
    }
    add('fight', 'Fight', ICONS.glove, 0).firstChild.insertAdjacentHTML('beforeend', `<u class="go">${ICONS.go}</u>`)
    const ranked = add('ranked', 'Ranked', ICONS.trophy, 1)
    this.division = el('em')
    ranked.firstChild.append(this.division)
    add('career', 'Career', ICONS.career, 2)
    add('fighter', 'Fighter', ICONS.fighter, 3)
    add('missions', 'Missions', ICONS.target, 4)
    add('gym', 'Gym', ICONS.gym, 5)
    add('learn', 'Learn', ICONS.learn, 6)
    this.goal = plate('p-goal', '<b></b><small></small><i><u></u></i><em></em>', () => this.goalGo && on[this.goalGo](), 1)
    this.left.append(this.goal, nav)
    this.nav = nav

    this.right = el('div', 'hub-r')
    this.me = el('div', 'me', '<span class="who"></span><div><b class="nm1"></b><p><em class="lvb">Level 1</em><i class="xpb"><u></u></i><b class="rec">0-0-0</b></p></div>')
    const extra = el('div', 'extras')
    this.gift = add('spin', '', ART.gift, 7, extra)
    this.gift.setAttribute('aria-label', 'Free spin')
    this.giftText = this.gift.querySelector('b')
    add('daily', 'Daily', ART.calendar, 8, extra)
    this.cash = plate('p-cash', `${coin}<b>$0</b><u class="plus">+</u>`, () => on.missions(), 4)
    this.cash.setAttribute('aria-label', 'Earn Cash')
    const col = el('div', 'money')
    col.append(this.cash)
    add('shop', 'Shop', ART.champ, 5, col).firstChild.insertAdjacentHTML('beforeend', `<u class="go">${ICONS.go}</u>`)
    this.pass = add('pass', 'Fight pass', ART.crown, 6, col)
    this.pass.firstChild.insertAdjacentHTML('beforeend', '<span class="ptier"><i><u></u></i><small></small></span>')
    this.right.append(extra, this.me, col)
    this.note = el('div', 'save-note')
    this.el.append(this.left, this.right, this.note)
    root.append(this.el)
    store.subscribe((p) => this.refresh(p))
    bloxity.subscribeAuth(() => this.refresh(store.profile))
    setInterval(() => this.visible && this.tick(), 1000)
  }
  get visible() {
    return !this.el.classList.contains('hidden')
  }
  get navTop() {
    return this.left.offsetTop + (this.goal.offsetHeight ? this.goal : this.nav).offsetTop
  }
  show(on) {
    if (on === this.visible) return
    this.el.classList.toggle('hidden', !on)
    if (on) this.refresh(store.profile)
  }
  // A panel is open over the left side.
  aside(on) {
    if (on === this.isAside) return
    this.isAside = on
    this.left.classList.toggle('away', on)
  }
  tick() {
    const p = store.profile
    const ready = spinReady(p)
    const text = ready ? 'Spin!' : clock(p.spinAt - Date.now())
    if (this.giftText.textContent !== text) this.giftText.textContent = text
    this.dots.spin.classList.toggle('hidden', !ready)
    this.gift.classList.toggle('ready', ready)
  }
  refresh(p) {
    const n = this.cash.querySelector('b')
    if (this.shownCash !== p.cash) {
      if (this.shownCash === undefined || !this.visible) n.textContent = money(p.cash)
      else {
        this.stopCount?.()
        this.stopCount = countUp(n, p.cash, { from: this.shownCash, format: money, time: p.cash > this.shownCash ? 1100 : 400, sound: null })
      }
      this.shownCash = p.cash
    }
    const l = levelOf(p.xp)
    const name = bloxity.displayName() === 'Offline' ? 'You' : bloxity.displayName()
    const pfp = bloxity.getPfp()
    if (this.pfp !== pfp) this.me.querySelector('.who').innerHTML = face((this.pfp = pfp))
    this.me.querySelector('.nm1').textContent = name
    this.me.querySelector('.lvb').textContent = `Level ${l.level}`
    this.me.querySelector('.xpb u').style.transform = `scaleX(${l.into / l.need})`
    this.me.querySelector('.rec').textContent = `${p.wins}-${p.losses}-${p.draws}`
    const tier = passTier(p)
    this.pass.querySelector('.ptier u').style.transform = `scaleX(${tier >= PASS.length ? 1 : (p.passXp - tier * PASS_STEP) / PASS_STEP})`
    this.pass.querySelector('.ptier small').textContent = `Tier ${tier}`
    this.note.textContent = store.saved ? '' : store.remote ? 'Playing as a guest: sign in to keep your progress.' : 'Offline: progress will not be saved.'
    const d = DIVISIONS[divisionOf(p.rp)]
    this.division.textContent = p.seasonFights ? d.name : `Season ${p.season}`
    this.division.style.background = p.seasonFights ? d.color : ''
    const goal = nextGoal(p)
    this.goalGo = goal?.go
    this.goal.classList.toggle('hidden', !goal)
    if (goal) {
      this.goal.querySelector('b').textContent = goal.text
      this.goal.querySelector('small').textContent = goal.sub
      this.goal.querySelector('em').textContent = tomorrow(p)
      this.goal.querySelector('u').style.transform = `scaleX(${goal.done})`
    }
    this.dots.daily.classList.toggle('hidden', !dailyReady(p))
    this.dots.shop.classList.toggle('hidden', p.crates < 1)
    this.dots.learn.classList.toggle('hidden', p.fights > 0)
    this.tick()
  }
  dot(id, on) {
    this.dots[id]?.classList.toggle('hidden', !on)
  }
}

// Coins jump out of `from` and fly into `to`; each one lands with its own note.
const pool = []
export function coinBurst(root, from, to, count = 14) {
  if (still.matches || !from || !to?.getClientRects().length) return play('coin')
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const x0 = a.left + a.width / 2
  const y0 = a.top + a.height / 2
  const x1 = b.left + 24
  const y1 = b.top + b.height / 2
  for (let i = 0; i < count; i++) {
    const c = pool.pop() ?? el('i', 'fly', coin)
    root.append(c)
    const ang = (i / count) * Math.PI * 2 + Math.random()
    const r = 70 + Math.random() * 110
    const at = (x, y, s, turn) => `translate3d(${x}px,${y}px,0) scale(${s}) rotate(${turn}deg)`
    const mx = x0 + Math.cos(ang) * r
    const my = y0 + Math.sin(ang) * r * 0.8
    const spin = Math.random() * 360
    const run = c.animate([
      { transform: at(x0, y0, 0.3, 0), opacity: 0 },
      { transform: at(mx, my, 1.25, spin), opacity: 1, offset: 0.36, easing: 'cubic-bezier(.6,0,.9,.6)' },
      { transform: at(x1, y1, 0.6, spin + 260), opacity: 1 },
    ], { duration: 720 + i * 42, easing: 'cubic-bezier(.1,.8,.3,1)' })
    run.onfinish = () => {
      c.remove()
      pool.push(c)
      play('coin', { rate: 0.85 + i * 0.05, gain: 0.8 })
      if (i % 3 === 0) to.animate([{ transform: 'scale(1.09)' }, { transform: 'none' }], { duration: 130 })
    }
  }
}

// Seven days, one reward each. Amounts come from the shared rules, never from here.
const PICTURE = ['stack', 'tall', 'crate', 'pile', 'sack', 'blueCrate', 'champ']
const TONE = ['grey', 'grey', 'blue', 'blue', 'violet', 'violet', 'gold']
const what = (r) => [r.cash && money(r.cash), r.crates && `${r.crates} crate${r.crates > 1 ? 's' : ''}`].filter(Boolean).join(' + ')
export class DailyRewards {
  // on: { claim(day, card), close() }
  constructor(root, on) {
    this.on = on
    this.el = el('div', 'daily hidden')
    this.el.addEventListener('click', (e) => e.target === this.el && this.close())
    this.box = el('div', 'daily-box')
    this.box.setAttribute('role', 'dialog')
    this.box.setAttribute('aria-label', 'Daily Rewards')
    this.el.append(this.box)
    root.append(this.el)
    setInterval(() => this.isOpen && this.tick(), 1000)
  }
  get isOpen() {
    return !this.el.classList.contains('hidden')
  }
  open() {
    this.el.classList.remove('hidden')
    play('whoosh')
    this.draw(true)
  }
  close() {
    if (!this.isOpen) return
    this.el.classList.add('hidden')
    play('back')
    this.on.close()
  }
  tick() {
    const n = this.box.querySelector('.next-in')
    if (n) n.textContent = dailyReady(store.profile) ? 'Tap a reward to claim it' : `Next reward in ${clock(untilTomorrow())}`
  }
  draw(first = false) {
    const p = store.profile
    this.box.classList.toggle('enter', first)
    this.box.innerHTML = `<header><h2>Daily Rewards</h2><span class="steps">${DAILY.map((_, i) => `<i class="${p.dailyClaimed.includes(i) ? 'on' : ''}"></i>`).join('')}</span></header><p class="sub">Come back every day · Day 7 is the big one</p>`
    const x = button('X', 'x', () => this.close(), { sound: 'back' })
    x.setAttribute('aria-label', 'Close')
    this.box.firstChild.append(x)
    const grid = el('div', 'day-grid')
    DAILY.forEach((r, i) => {
      const got = p.dailyClaimed.includes(i)
      const open = i < p.dailyDay && !got
      const state = got ? 'got' : open ? 'ready' : i === p.dailyDay ? 'next' : 'locked'
      const tag = got ? '<em class="ok">Claimed</em>' : open ? '<em class="now">Claim</em>' : state === 'next' ? '<em>Next</em>' : `<em class="lk">${ICONS.lock}</em>`
      const c = button(`<span class="art ${TONE[i]}">${ART[PICTURE[i]]}${got ? '<s><svg viewBox="0 0 48 48"><path d="M11 25l9 9 18-20" fill="none" stroke="#0c2413" stroke-width="7"/></svg></s>' : ''}</span><strong>Day ${i + 1}</strong>${tag}<b class="t-${TONE[i]}">${what(r)}</b>`, `dcard ${state}`, () => {
        if (open) this.on.claim(i, c)
        else play('denied')
      })
      c.setAttribute('aria-label', `Day ${i + 1}: ${what(r)}, ${state}`)
      c.style.setProperty('--i', i)
      grid.append(c)
    })
    this.box.append(grid, el('p', 'next-in'))
    this.tick()
  }
}
