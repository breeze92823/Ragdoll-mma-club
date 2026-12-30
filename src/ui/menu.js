import { CLASSES, LADDER, ladderAt } from '../shared/ladder.js'
import {
  CRATE_PRICE, CUP, FIRST_WIN, ITEMS, PASS, PASS_STEP, RARITIES, SLOTS, SPIN, UPGRADES, UPGRADE_MAX, challengesOf, item, levelOf, passTier, upgradeCost, utcDay,
} from '../shared/economy.js'
import {
  BACK, DIVISIONS, MASTERY, PRESTIGE, PRESTIGE_GIFT, TITLES, WEEK_DAYS, WEEK_GOALS, divisionOf, inFirstWeek, isBack, passOf, seasonEnds, seasonName,
} from '../shared/progress.js'
import { STYLES } from '../shared/bot.js'
import { store } from '../store.js'
import { play } from '../audio.js'
import { button, countUp, el, esc, money } from './dom.js'
import { CONTROLS, cap, says } from './keys.js'
import { DailyRewards, coinBurst, dailyReady, spinReady, untilTomorrow } from './home.js'

// The gym's interface (Cash and level, FIGHT, the side buttons) and the panels that both the gym and
// the main menu (home.js) open. Panels never go near Bloxity's corner and always have a reachable close button.
const ICON = {
  home: '<path d="M3 12l9-8 9 8M6 10v10h12V10M10 20v-6h4v6"/>',
  career: '<path d="M6 3h12v5a6 6 0 0 1-12 0zM3 4h3v4M21 4h-3v4M12 14v4M8 21h8"/>',
  shop: '<path d="M4 9h16l-1 11H5zM8 9V7a4 4 0 0 1 8 0v2"/>',
  train: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
  crates: '<path d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"/>',
  pass: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM13 6v12"/>',
  learn: '<path d="M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14"/>',
  missions: '<path d="M12 4a8 8 0 1 0 8 8M12 9a3 3 0 1 0 3 3M12 12l8-8M16 4v4h4"/>',
  daily: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>',
}
const glove = (i) => `<svg viewBox="0 0 48 48"><rect x="11" y="6" width="27" height="25" rx="10" fill="${i.gloves}"/><rect x="5" y="14" width="13" height="15" rx="6" fill="${i.gloves}" stroke="#0004"/><rect x="13" y="30" width="23" height="6" fill="#0005"/><rect x="13" y="35" width="23" height="8" rx="2" fill="#f2f0ea"/></svg>`
const shorts = (i) => `<svg viewBox="0 0 48 48"><path d="M8 10h32l3 28H27l-3-14-3 14H5z" fill="${i.shorts}"/><path d="M8 10h32v6H8z" fill="${i.trim}"/><path d="M8 16l-3 22h4l3-22zM40 16l3 22h-4l-3-22z" fill="${i.trim}"/></svg>`
const wraps = (i) => `<svg viewBox="0 0 48 48"><path d="M16 5h16v38H16z" fill="#c99a74"/><path d="M14 14h20v5H14zM14 21h20v5H14zM14 28h20v5H14zM14 35h20v5H14z" fill="${i.wraps}"/></svg>`
const fx = (i) => `<svg viewBox="0 0 48 48"><path d="M24 3l5 13 14-3-9 11 9 11-14-3-5 13-5-13-14 3 9-11-9-11 14 3z" fill="${i.color ?? '#8b93a5'}"/></svg>`
const pose = () => '<svg viewBox="0 0 48 48"><g fill="#ffcf4a"><rect x="18" y="9" width="12" height="11"/><rect x="15" y="21" width="18" height="15"/><rect x="7" y="3" width="6" height="21"/><rect x="35" y="3" width="6" height="21"/><rect x="16" y="37" width="7" height="9"/><rect x="25" y="37" width="7" height="9"/></g></svg>'
const PIC = { gloves: glove, shorts, wraps, walkout: fx, ko: fx, pose }
const pic = (i) => PIC[i.slot](i)
const rewardText = (r) => [r.cash && money(r.cash), r.crates && `${r.crates} crate${r.crates > 1 ? 's' : ''}`, r.item && item(r.item).name].filter(Boolean).join(' + ')
const WHY = { cash: 'Not enough Cash. Win a fight!', owned: 'You already own this.', locked: 'Not unlocked yet.', max: 'Fully trained.', none: 'None left.', loading: 'Still loading your progress.', save: 'Could not save. Nothing was spent.', offline: 'Connection lost. Nothing was spent.' }

// Prizes are shown in the shop while they can still be won.
const canWin = (p, i) => i.prize === 'MASTERY' || (i.prize === 'ROOKIE CUP' ? p.cup < CUP.length : passOf(p.season).some((r) => r.item === i.id))
const today = () => utcDay(Date.now())
const weekReady = (p) => inFirstWeek(p, today()) && WEEK_GOALS.some((g) => g.have(p) >= g.goal && !p.weekClaimed.includes(g.id))
const backReady = (p) => isBack(p, today()) && (!p.backClaimed.includes('gift') || (p.backFights >= BACK.fights && !p.backClaimed.includes('mission')))
const masteryReady = (p) => MASTERY.some((m) => m.goals.some((g, i) => m.have(p) >= g && !p.masteryClaimed.includes(`${m.id}:${i}`)))
const inDays = (ms) => { const d = Math.max(1, Math.ceil(ms / 86_400_000)); return `${d} day${d > 1 ? 's' : ''}` }

export class Menu {
  // on: { fight(), career(step), tutorial(), practice() }
  constructor(root, on) {
    this.on = on
    this.el = el('div', 'menu hidden')
    this.top = el('div', 'wallet', '<div class="cash"><b>$0</b></div><div class="lvl"><span>LV <b>1</b></span><i><u></u></i></div>')
    this.rail = el('div', 'rail')
    this.dots = {}
    for (const [id, name] of [['home', 'Home'], ['career', 'Career'], ['shop', 'Shop'], ['train', 'Train'], ['crates', 'Crates'], ['pass', 'Pass'], ['daily', 'Daily'], ['missions', 'Missions'], ['learn', 'Learn']]) {
      const b = button(`<svg viewBox="0 0 24 24">${ICON[id]}</svg><em>${name}</em>`, 'side', () => (id === 'home' ? this.on.home() : this.open(id)))
      b.setAttribute('aria-label', name)
      this.dots[id] = el('i', 'dot hidden')
      b.append(this.dots[id])
      this.rail.append(b)
    }
    this.go = el('div', 'start')
    this.fightBtn = button('Fight', 'gold big fight', () => this.on.fight())
    this.sub = el('div', 'start-sub')
    this.go.append(this.sub, this.fightBtn)
    this.saveNote = el('div', 'save-note')
    this.action = button('', 'action hidden', () => this.on.action?.())
    this.panel = el('div', 'panel hidden')
    this.toastEl = el('div', 'toast')
    this.el.append(this.top, this.rail, this.go, this.action, this.saveNote)
    root.append(this.el, this.panel, this.toastEl)
    this.root = root
    this.daily = new DailyRewards(root, { claim: (day, card) => this.claimDaily(day, card), close: () => this.on.panel?.(null) })
    this.shopSlot = 'gloves'
    store.subscribe((p) => this.refresh(p))
    window.addEventListener('keydown', (e) => e.code === 'Backspace' && !(e.target instanceof HTMLInputElement) && (this.daily.isOpen ? this.daily.close() : this.close()))
  }
  show(on) {
    this.el.classList.toggle('hidden', !on)
    if (!on) this.close()
  }
  setAction(a) {
    this.action.classList.toggle('hidden', !a)
    if (a) this.action.firstChild.innerHTML = `<kbd>E</kbd>${esc(a.label)}`
  }
  toast(text) {
    this.toastEl.textContent = text
    this.toastEl.classList.remove('go')
    void this.toastEl.offsetWidth
    this.toastEl.classList.add('go')
  }
  refresh(p) {
    const cash = this.top.querySelector('.cash b')
    if (this.cash !== p.cash) {
      if (this.cash === undefined || this.el.classList.contains('hidden')) cash.textContent = money(p.cash)
      else countUp(cash, p.cash, { from: this.cash, format: money, time: 500, sound: null })
      this.cash = p.cash
    }
    const l = levelOf(p.xp)
    this.top.querySelector('.lvl b').textContent = l.level
    this.top.querySelector('.lvl u').style.width = `${(l.into / l.need) * 100}%`
    const dot = (id, on) => this.dots[id].classList.toggle('hidden', !on)
    dot('crates', p.crates > 0)
    dot('pass', passTier(p) > p.passClaimed.length)
    const missions = challengesOf(p.challengeDay).some((c) => (p.challenge[c.id] ?? 0) >= c.goal && !p.challengeClaimed.includes(c.id))
    const train = Object.keys(UPGRADES).some((u) => p.up[u] < UPGRADE_MAX && p.cash >= upgradeCost(p.up[u]))
    dot('daily', dailyReady(p))
    const firstWin = (p.onlineWins > 0 && !p.firstWin) || weekReady(p) || backReady(p)
    dot('missions', missions || firstWin || p.spins > 0)
    dot('train', train)
    this.onDots?.({ missions: missions || firstWin, fighter: train || masteryReady(p), ranked: !!p.prize, career: p.step >= LADDER.length && p.prestige < PRESTIGE.length })
    this.sub.textContent = 'Fight other players'
    this.saveNote.textContent = store.saved ? '' : store.remote ? 'Playing as a guest: sign in to keep your progress.' : 'Offline: progress will not be saved.'
    if (this.isOpen && !this.busy) this.draw()
    if (this.daily.isOpen) this.daily.draw()
  }

  get isOpen() {
    return !this.panel.classList.contains('hidden')
  }
  // fresh: the player has just finished the tutorial.
  open(id, fresh = false) {
    if (id === 'daily') {
      this.close()
      this.daily.open()
      return this.on.panel?.('daily')
    }
    play('whoosh', { gain: 0.6 })
    this.id = id
    this.fresh = fresh
    this.panel.classList.remove('hidden')
    this.panel.scrollTop = 0
    this.draw()
    this.on.panel?.(id)
  }
  close() {
    if (this.daily.isOpen) this.daily.close()
    if (!this.isOpen) return
    play('back', { gain: 0.7 })
    this.panel.classList.add('hidden')
    this.busy = false
    this.on.panel?.(null)
  }
  frame(title, body, extra = '') {
    this.panel.innerHTML = `<header><h2>${title}</h2><span class="p-cash">${money(store.profile.cash)}</span></header>${extra}`
    const x = button('✕', 'close', () => this.close())
    x.setAttribute('aria-label', 'Close')
    this.panel.querySelector('header').append(x)
    const b = el('div', 'body')
    b.append(...body)
    this.panel.append(b)
    return b
  }
  async claimDaily(day, card) {
    // Remember where the card was: the window is drawn again as soon as the profile changes.
    const spot = card.getBoundingClientRect()
    await this.do('claimDaily', { day }, (r) => {
      play('claim')
      if (r.got?.cash) this.coins({ getBoundingClientRect: () => spot })
      if (r.got?.crates) this.toast(`${r.got.crates > 1 ? `${r.got.crates} crates` : 'A crate'} added: open it in the shop`)
      this.on.reward?.()
    })
  }
  // Coins from an element (or a place) into whichever Cash counter is on screen.
  coins(from, count) {
    coinBurst(this.root, from, this.on.cashAt?.() ?? this.top, count)
  }
  async do(type, args, after) {
    if (this.waiting) return
    this.waiting = true
    let r
    try {
      r = await store.act(type, args)
    } catch {
      r = { ok: false, reason: 'offline' }
    }
    this.waiting = false
    if (!r.ok) {
      play('denied')
      this.toast(WHY[r.reason] ?? 'That did not work.')
    } else if (after) after(r)
    return r
  }
  draw() {
    this[`draw_${this.id}`]?.(store.profile)
  }

  draw_career(p) {
    const body = CLASSES.map((c, ci) => {
      const s = el('section', 'cls', `<h3 style="--k:${c.belt}">${esc(c.name)} ${p.step >= (ci + 1) * 5 ? '<em>CHAMPION</em>' : ''}</h3>`)
      c.fighters.forEach((f, i) => {
        const step = ci * 5 + i
        const state = step < p.step ? 'beaten' : step === p.step ? 'next' : 'locked'
        const row = el('div', `foe ${state}`, `<div><b>${esc(f.name)}</b><small>“${esc(f.nick)}” · ${esc(STYLES[f.style].name)} · ${f.record}${i === 4 ? ' · BELT HOLDER' : ''}</small></div>`)
        if (state !== 'locked') row.append(button(state === 'next' ? (i === 4 ? 'Title fight' : 'Fight') : 'Again', state === 'next' ? 'gold' : '', () => this.on.career(step)))
        else row.append(el('span', 'lock', 'LOCKED'))
        s.append(row)
      })
      return s
    })
    const next = PRESTIGE[p.prestige]
    if (p.step >= LADDER.length && next) {
      const row = el('div', 'foe next', `<div><b>Prestige ${p.prestige + 1}</b><small>Start the career again against better fighters for the ${next.name.toLowerCase()}. Your Cash, gear and training stay. You get ${rewardText(PRESTIGE_GIFT)}.</small></div>`)
      row.append(button('Prestige', 'gold', () => this.do('prestige', {}, () => (play('levelUp'), this.toast(`${next.name}! The career starts again.`), this.on.reward?.()))))
      body.unshift(row)
    }
    const belt = PRESTIGE[p.prestige - 1]
    this.frame('Career', body, `${belt ? `<p class="champ-title" style="color:${belt.color}">Prestige ${p.prestige} · ${belt.name}</p>` : ''}<p class="lead">Beat all ${LADDER.length}. Every fighter plays by the same rules as you.</p>`)
    // Not scrollIntoView: that also scrolls the page around the panel.
    const at = this.panel.querySelector('.foe.next')
    if (at) this.panel.scrollTop = at.offsetTop - this.panel.clientHeight / 2
  }

  shopTabs(p) {
    const tabs = el('div', 'tabs')
    const at = this.id === 'crates' ? 'crates' : this.shopSlot
    for (const [id, name] of [...Object.entries(SLOTS), ['crates', p.crates ? `Crates (${p.crates})` : 'Crates']]) {
      tabs.append(button(name, id === at ? 'gold' : '', () => {
        if (this.busy) return
        if (id !== 'crates') this.shopSlot = id
        this.id = id === 'crates' ? 'crates' : 'shop'
        this.draw()
      }))
    }
    return tabs
  }
  draw_shop(p) {
    const tabs = this.shopTabs(p)
    const grid = el('div', 'grid')
    for (const i of ITEMS.filter((x) => x.slot === this.shopSlot && (!x.prize || p.owned.includes(x.id) || canWin(p, x)))) {
      const owned = p.owned.includes(i.id)
      const on = p.gear[i.slot] === i.id
      const c = el('div', `card ${on ? 'on' : ''}`, `<div class="pic" style="--k:${RARITIES[i.rarity].color}">${pic(i)}</div><b>${esc(i.name)}</b><small style="color:${RARITIES[i.rarity].color}">${RARITIES[i.rarity].name}</small>`)
      if (on) c.append(el('span', 'tag', 'WORN'))
      else if (owned) c.append(button('Wear', '', () => this.do('equip', { id: i.id }, () => this.on.gear?.(i.slot))))
      else if (i.prize) c.append(el('span', 'tag dim', `${i.prize} PRIZE`))
      else if (i.video) c.append(el('span', 'tag dim', 'VIDEO REWARD'))
      else {
        const b = button(money(i.price), 'gold', () => this.do('buy', { id: i.id }, () => (play('coin'), this.toast(`${i.name} is yours`), this.on.gear?.(i.slot))))
        b.classList.toggle('poor', p.cash < i.price)
        c.append(b)
      }
      grid.append(c)
    }
    const extra = this.shopSlot === 'gloves' || this.shopSlot === 'shorts' ? this.on.videoCards?.() : null
    this.frame('Shop', [tabs, grid, ...(extra ? [extra] : [])])
  }

  // Your fighter: record, what you wear (tried on at once by the fighter beside the panel), training.
  draw_fighter(p) {
    const stats = el('div', 'stats3', [['Record', `${p.wins}-${p.losses}-${p.draws}`], ['Knockouts', p.knockouts], ['Best streak', p.bestStreak]].map(([k, v]) => `<div><b>${v}</b><small>${k}</small></div>`).join(''))
    const gear = el('div', 'grid worn')
    for (const [slot, name] of Object.entries(SLOTS)) {
      const mine = ITEMS.filter((i) => i.slot === slot && p.owned.includes(i.id))
      const now = item(p.gear[slot])
      const c = el('div', 'card', `<div class="pic" style="--k:${RARITIES[now.rarity].color}">${pic(now)}</div><small>${name}</small><b>${esc(now.name)}</b>`)
      if (mine.length > 1) c.append(button(`Change ${mine.indexOf(now) + 1}/${mine.length}`, '', () => this.do('equip', { id: mine[(mine.indexOf(now) + 1) % mine.length].id }, () => this.on.gear?.(slot))))
      else c.append(button('Get more', '', () => ((this.shopSlot = slot), this.open('shop'))))
      gear.append(c)
    }
    this.frame('Fighter', [...(p.cupWon ? [el('p', 'champ-title', 'Rookie Cup champion')] : []), stats, button(`Mastery and titles${masteryReady(p) ? ' · rewards waiting' : ''}`, 'gold', () => this.open('mastery')), gear, el('h3', '', 'Training'), ...this.upgradeRows(p)])
  }
  draw_train(p) {
    this.frame('Train', this.upgradeRows(p), '<p class="lead">Each level is worth 3% in career fights. Online the effect is capped at 10%, so skill decides.</p>')
  }
  upgradeRows(p) {
    return Object.entries(UPGRADES).map(([id, u]) => {
      const lv = p.up[id]
      const row = el('div', 'up', `<div><b>${u.name}</b><small>${u.text}</small><span class="pips">${Array.from({ length: UPGRADE_MAX }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span></div>`)
      if (lv >= UPGRADE_MAX) row.append(el('span', 'tag', 'MAX'))
      else {
        const b = button(money(upgradeCost(lv)), 'gold', () => this.do('upgrade', { id }, () => play('levelUp', { gain: 0.4, rate: 1.4 })))
        b.classList.toggle('poor', p.cash < upgradeCost(lv))
        row.append(b)
      }
      return row
    })
  }

  draw_crates(p) {
    const stage = el('div', 'crate-stage', `<div class="crate"><svg viewBox="0 0 64 64"><path d="M6 20l26-12 26 12v26L32 58 6 46z" fill="#8a1a1a"/><path d="M6 20l26 12 26-12M32 32v26" stroke="#ffcf4a" stroke-width="3" fill="none"/><path d="M6 20l26-12 26 12-26 12z" fill="#c22a2a" stroke="#ffcf4a" stroke-width="2"/></svg></div><div class="crate-out"></div>`)
    const row = el('div', 'btns')
    const open = button(`Open (${p.crates})`, 'gold big', () => this.openCrate(stage))
    open.disabled = p.crates < 1
    const buy = button(`Buy ${money(CRATE_PRICE)}`, 'big', () => this.do('buyCrate', {}, () => play('coin')))
    buy.classList.toggle('poor', p.cash < CRATE_PRICE)
    row.append(open, buy)
    const odds = el('div', 'odds', Object.values(RARITIES).map((r) => `<span style="--k:${r.color}">${r.name}<b>${r.odds}%</b></span>`).join(''))
    this.frame('Fight Crates', [this.shopTabs(p), stage, row, odds, el('p', 'lead', 'One item in every crate. Already own it? You get Cash back.')])
  }
  async openCrate(stage) {
    if (this.busy) return
    this.busy = true
    const crate = stage.querySelector('.crate')
    const out = stage.querySelector('.crate-out')
    out.innerHTML = ''
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    let r = null
    const ask = this.do('openCrate', {}, (x) => (r = x))
    for (let i = 0; i < 4; i++) {
      crate.classList.remove('shake')
      void crate.offsetWidth
      crate.classList.add('shake')
      play('crateShake', { rate: 0.9 + i * 0.14 })
      await wait(330 - i * 45)
    }
    await ask
    if (r) {
      const i = item(r.id)
      play('crateOpen')
      if (r.rarity === 'epic' || r.rarity === 'legendary') play('levelUp')
      crate.classList.add('burst')
      out.innerHTML = `<div class="reveal" style="--k:${RARITIES[r.rarity].color}">${pic(i)}<b>${esc(i.name)}</b><small>${RARITIES[r.rarity].name} · ${SLOTS[i.slot]}</small>${r.refund ? `<em>Duplicate: +${money(r.refund)}</em>` : '<em>NEW!</em>'}</div>`
      await wait(1500)
    }
    this.busy = false
    if (!this.isOpen || this.id !== 'crates') return
    const html = out.innerHTML
    this.draw()
    this.panel.querySelector('.crate-out').innerHTML = html
    this.panel.querySelector('.crate').classList.toggle('burst', !!r)
  }

  draw_pass(p) {
    const tier = passTier(p)
    const into = p.passXp - tier * PASS_STEP
    const list = el('div', 'tiers')
    passOf(p.season).forEach((r, i) => {
      const got = p.passClaimed.includes(i)
      const c = el('div', `tier ${got ? 'got' : i < tier ? 'ready' : ''}`, `<small>${i + 1}</small>${r.item ? pic(item(r.item)) : `<strong>${r.cash ? '$' : '📦'}</strong>`}<b>${esc(rewardText(r))}</b>`)
      if (i < tier && !got) c.append(button('Claim', 'gold', () => this.do('claimPass', { tier: i }, () => (play('levelUp', { gain: 0.5 }), r.cash && this.coins(c), this.on.gear?.()))))
      else c.append(el('span', 'tag dim', got ? 'CLAIMED' : `${(i + 1) * PASS_STEP} XP`))
      list.append(c)
    })
    this.frame('Fight Pass', [list], `<p class="lead">Season ${p.season}: ${seasonName(p.season)}. Free for everyone, new again in ${inDays(seasonEnds(p.season) - Date.now())}.</p><div class="passbar"><span>Tier ${tier} / ${PASS.length}</span><i class="bar"><u style="width:${tier >= PASS.length ? 100 : (into / PASS_STEP) * 100}%"></u></i></div>`)
    const ready = list.querySelector('.ready')
    if (ready) list.scrollLeft = ready.offsetLeft - list.clientWidth / 2
  }

  // Every control on one page, and the way back into the tutorial.
  draw_learn(p) {
    const list = el('div', 'keys', Object.keys(CONTROLS).map((id) => `<div class="keyrow"><span class="cap">${cap(id)}</span><div><b>${CONTROLS[id].name}</b><small>${says(id)}</small></div></div>`).join(''))
    const tips = el('ul', 'tips', '<li><b>Best combo:</b> jab › cross › head kick.</li><li><b>Block late:</b> press just before a hit lands and it is a perfect block.</li><li><b>Quick beats power, power beats a guard, a guard or a dodge beats quick.</b></li><li><b>Moving in</b> turns a cross into an overhand, <b>moving back</b> into an uppercut.</li><li><b>Health:</b> head or body at zero is a knockout. Legs at zero puts you down.</li><li><b>Thin gold bar:</b> stamina. When it is low you hit softer and slower.</li>')
    const row = el('div', 'btns')
    const fight = button('First fight', 'gold big', () => this.on.career(Math.min(p.step, LADDER.length - 1)))
    const again = button(this.fresh ? 'Again' : 'Play the tutorial', this.fresh ? 'big' : 'gold big', () => this.on.tutorial())
    row.append(...(this.fresh ? [fight, again] : [again]), button('Practice', 'big', () => this.on.practice()))
    this.frame(this.fresh ? 'You’re ready!' : 'How to fight', this.fresh ? [row, list, tips] : [list, tips, row])
  }

  // One goal with its bar: the reward, a button once it is reached, or DONE.
  goalRow(text, have, goal, give, got, action, args, sub) {
    const n = Math.min(goal, Math.floor(have))
    const row = el('div', 'up', `<div><b>${esc(text)}</b><small>${sub ?? `${n} / ${goal}`}</small><i class="bar"><u style="width:${(n / goal) * 100}%"></u></i></div>`)
    if (got) row.append(el('span', 'tag dim', 'DONE'))
    else if (n >= goal) row.append(button(rewardText(give), 'gold', () => {
      const at = row.getBoundingClientRect()
      this.do(action, args, (r) => (play('claim'), r.got?.cash && this.coins({ getBoundingClientRect: () => at }), this.on.gear?.()))
    }))
    else row.append(el('span', 'tag', rewardText(give)))
    return row
  }
  draw_mastery(p) {
    const rows = MASTERY.map((m) => {
      const have = m.have(p)
      const open = m.goals.findIndex((_, i) => !p.masteryClaimed.includes(`${m.id}:${i}`))
      const i = open < 0 ? 2 : open
      const give = i === 1 ? `${rewardText(m.gives[1])} and the title “${m.title}”` : rewardText(m.gives[i])
      return this.goalRow(m.name, have, m.goals[i], m.gives[i], open < 0, 'claimMastery', { id: m.id, tier: i }, `${m.text}: ${Math.floor(have)} / ${m.goals[i]} · Step ${i + 1} of 3 · ${give}`)
    })
    const titles = el('div', 'titles')
    for (const t of [{ id: '', name: 'No title', how: '', have: () => true }, ...TITLES]) {
      const ok = t.have(p)
      const b = button(`${esc(t.name)}${ok ? '' : `<small>${esc(t.how)}</small>`}`, p.title === t.id ? 'gold' : '', () => this.do('setTitle', { id: t.id }, () => play('select')))
      b.disabled = !ok
      titles.append(b)
    }
    this.frame('Mastery', [...rows, el('h3', '', 'Your title'), el('p', 'lead', 'Everybody in the gym can see it.'), titles])
  }
  draw_ranked(p) {
    const at = divisionOf(p.rp)
    const d = DIVISIONS[at]
    const next = DIVISIONS[at + 1]
    const body = []
    if (p.prize) body.push(this.goalRow(`Season ${p.prize[0]} is over: ${DIVISIONS[p.prize[1]].name}`, 1, 1, DIVISIONS[p.prize[1]].prize, false, 'claimSeason', {}, 'Your reward for the season'))
    const done = next ? (p.rp - d.from) / (next.from - d.from) : 1
    body.push(el('div', 'badge', `<b style="color:${d.color}">${p.seasonFights ? d.name : 'Not placed yet'}</b><span>${p.seasonFights ? `${p.rp} points${next ? ` · ${next.from - p.rp} to ${next.name}` : ''}` : 'Finish one quick match against another player'}</span><i class="bar"><u style="width:${done * 100}%;background:${d.color}"></u></i>`))
    body.push(button('Find a fight', 'gold big', () => (this.close(), this.on.fight())))
    const gym = this.on.gymRanks?.() ?? []
    if (gym.length) body.push(el('h3', '', 'In this gym'), el('div', 'ranks', gym.map((r, i) => `<div class="${r.me ? 'me1' : ''}"><i>${i + 1}</i><b>${r.crown ? '👑 ' : ''}${esc(r.name)}</b><span style="color:${DIVISIONS[divisionOf(r.points)].color}">${DIVISIONS[divisionOf(r.points)].name}</span><em>${r.points}</em></div>`).join('')))
    body.push(el('h3', '', 'Season rewards'), el('div', 'ranks', DIVISIONS.map((x, i) => `<div class="${i === p.peak && p.seasonFights ? 'me1' : ''}"><b style="color:${x.color}">${x.name}</b><span>${x.from}+ points</span><em>${esc(rewardText(x.prize))}</em></div>`).reverse().join('')))
    if (p.badges.length) body.push(el('h3', '', 'Past seasons'), el('p', 'lead', p.badges.map(([s, i]) => `Season ${s}: ${DIVISIONS[i].name}`).reverse().join(' · ')))
    this.frame('Ranked', body, `<p class="lead">Season ${p.season}: ${seasonName(p.season)} · ends in ${inDays(seasonEnds(p.season) - Date.now())}. Quick matches against players count. A division you reach stays yours all season; your best one is paid at the end.</p>`)
  }
  draw_missions(p) {
    const ch = el('div', 'chal')
    if (isBack(p, today())) {
      ch.append(el('h3', '', 'Welcome back'))
      ch.append(this.goalRow('A gift for coming back', 1, 1, BACK.gift, p.backClaimed.includes('gift'), 'claimBack', { id: 'gift' }))
      ch.append(this.goalRow(`Finish ${BACK.fights} fights within ${BACK.days} days`, p.backFights, BACK.fights, BACK.mission, p.backClaimed.includes('mission'), 'claimBack', { id: 'mission' }))
    }
    if (inFirstWeek(p, today())) {
      const left = p.born + WEEK_DAYS - today()
      ch.append(el('h3', '', 'Your first week'), el('p', 'lead', left > 1 ? `${left} days left` : 'Last day'))
      // What can be claimed first, what is done last.
      const order = (g) => (p.weekClaimed.includes(g.id) ? 2 : g.have(p) >= g.goal ? 0 : 1)
      for (const g of [...WEEK_GOALS].sort((a, b) => order(a) - order(b))) ch.append(this.goalRow(g.text, g.have(p), g.goal, g.give, p.weekClaimed.includes(g.id), 'claimWeek', { id: g.id }))
    }
    ch.append(el('h3', '', 'Today’s challenges'), el('p', 'lead', `New ones in ${Math.floor(untilTomorrow() / 3600000)}h ${Math.floor(untilTomorrow() / 60000) % 60}m`))
    if (!p.firstWin) {
      const n = Math.min(1, p.onlineWins)
      const row = el('div', 'up', `<div><b>Beat another player online</b><small>Once · win a quick match against a player in your gym</small><i class="bar"><u style="width:${n * 100}%"></u></i></div>`)
      const prize = rewardText(FIRST_WIN)
      if (n) row.append(button(prize, 'gold', (b) => { const at = b.getBoundingClientRect(); this.do('claimFirstWin', {}, () => (play('claim'), this.coins({ getBoundingClientRect: () => at }))) }))
      else row.append(el('span', 'tag', prize))
      ch.append(row)
    }
    for (const c of challengesOf(p.challengeDay)) {
      const n = Math.min(c.goal, p.challenge[c.id] ?? 0)
      const got = p.challengeClaimed.includes(c.id)
      const row = el('div', 'up', `<div><b>${esc(c.text)}</b><small>${n} / ${c.goal}</small><i class="bar"><u style="width:${(n / c.goal) * 100}%"></u></i></div>`)
      if (got) row.append(el('span', 'tag dim', 'DONE'))
      else if (n >= c.goal) row.append(button(`+${money(c.cash)}`, 'gold', (b) => { const at = b.getBoundingClientRect(); this.do('claimChallenge', { id: c.id }, () => (play('claim'), this.coins({ getBoundingClientRect: () => at }))) }))
      else row.append(el('span', 'tag', money(c.cash)))
      ch.append(row)
    }
    const N = SPIN.wedges.length
    const colors = ['#b5121a', '#1b1e28', '#143fb8', '#e8b33a', '#1b1e28', '#7a35b8']
    const spin = el('div', 'spin', `<h3>Corner man’s wheel</h3><div class="wheel-box"><div class="wheel" style="background:conic-gradient(${SPIN.wedges.map((_, i) => `${colors[i]} ${(i / N) * 100}% ${((i + 1) / N) * 100}%`).join(',')})">${SPIN.wedges.map((w, i) => `<span style="transform:rotate(${((i + 0.5) / N) * 360}deg)"><b>${w.cash ? `$${w.cash}` : 'CRATE'}</b></span>`).join('')}</div><i class="pin"></i></div>`)
    const total = SPIN.wedges.reduce((n, w) => n + w.weight, 0)
    const b = button(spinReady(p) ? `Spin${p.spins > 1 ? ` (${p.spins})` : ''}` : `Next in ${Math.max(1, Math.ceil((p.spinAt - Date.now()) / 60000))} min`, 'gold big', () => this.spin(spin))
    b.disabled = !spinReady(p)
    spin.append(b, el('small', 'lead', SPIN.wedges.map((w) => `${w.cash ? money(w.cash) : 'Crate'} ${Math.round((w.weight / total) * 100)}%`).join(' · ')))
    const extra = this.on.extraSpin?.()
    if (extra) spin.append(extra)
    this.frame('Missions', [el('div', 'two')])
    this.panel.querySelector('.two').append(ch, spin)
  }
  async spin(box) {
    if (this.busy) return
    this.busy = true
    let r = null
    await this.do('spin', {}, (x) => (r = x))
    if (r) {
      const N = SPIN.wedges.length
      const i = SPIN.wedges.findIndex((w) => w.id === r.id)
      const wheel = box.querySelector('.wheel')
      wheel.style.transform = `rotate(${360 * 5 - ((i + 0.5) / N) * 360}deg)`
      for (let k = 0; k < 14; k++) setTimeout(() => play('tick'), 2600 * (1 - (1 - k / 14) ** 0.45))
      await new Promise((ok) => setTimeout(ok, 2750))
      if (r.got.cash) this.coins(wheel)
      else play('claim')
      this.toast(`You won ${rewardText(r.got)}`)
    }
    this.busy = false
    if (this.isOpen && this.id === 'missions') this.draw()
  }
}
