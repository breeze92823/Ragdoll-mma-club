import { play } from '../audio.js'
import { CUP, inCup, levelOf } from '../shared/economy.js'
import { DIVISIONS, divisionOf, titleName } from '../shared/progress.js'
import { store } from '../store.js'
import { ICONS } from './art.js'
import { button, el, esc } from './dom.js'
import { clock, face, plate } from './home.js'

export const cupText = ({ fight, of }) => `Rookie Cup · ${fight === of ? 'The final' : `Fight ${fight} of ${of}`}`
export const rivalText = (r) => `Rival match · ${r.wins > r.losses ? 'You lead' : r.wins < r.losses ? 'They lead' : 'All square'} ${Math.max(r.wins, r.losses)}-${Math.min(r.wins, r.losses)}`
export const championText = (c, me) => (c.corner === me ? `Your streak of ${c.streak} is on the line` : `Gym champion · end their streak for $${c.bounty}`)
// rank: points + 1 as the server shows them, 0 = not placed this season.
export const divisionTag = (rank) => {
  const d = rank ? DIVISIONS[divisionOf(rank - 1)] : null
  return d ? `<em class="dv" style="--k:${d.color}">${d.name}</em>` : ''
}
const titleTag = (id) => (id ? `<i class="ttl">${esc(titleName(id))}</i>` : '')
// How far somebody is in the Rookie Cup, or null when it is over or skipped.
export const cupOf = (p) => (inCup(p) ? { fight: p.cup + 1, of: CUP.length } : null)
export const cupPips = ({ fight, of }) => `<span class="cup-pips">${Array.from({ length: of }, (_, i) => `<i class="${i < fight - 1 ? 'on' : i === fight - 1 ? 'now' : ''}"></i>`).join('')}</span>`

// The multiplayer screen: you on the red side, a question mark on the blue side, and in the middle
// how to find somebody. When an opponent is found it becomes the VS countdown.
export class Versus {
  // on: { back(), quick(), stop(), bot(), invite(id) -> Promise<bool>, watch(id), people(friends) -> list, online(), stale() }
  constructor(root, on) {
    this.on = on
    this.view = 'main'
    this.invited = new Map() // id -> until when
    this.el = el('div', 'vsx hidden')
    this.el.innerHTML = '<h1>Multiplayer<i></i></h1><div class="q">?</div><div class="tag l"></div><div class="tag r"></div><div class="vs hidden"><b>VS</b><small class="hidden"></small><em></em></div>'
    this.back = plate('p-back', `${ICONS.back}<b>Back</b>`, () => this.goBack())
    this.box = el('div', 'find')
    this.el.append(this.back, this.box)
    root.append(this.el)
    this.vs = this.el.querySelector('.vs')
    window.addEventListener('keydown', (e) => e.code === 'Backspace' && this.isOpen && !this.revealing && this.goBack())
    setInterval(() => this.isOpen && this.tick(), 1000)
  }
  get isOpen() {
    return !this.el.classList.contains('hidden')
  }
  show(on) {
    this.el.classList.toggle('hidden', !on)
    if (!on) this.revealing = false
  }
  open(view = 'main') {
    this.revealing = false
    this.el.classList.remove('found')
    this.vs.classList.add('hidden')
    this.tag(0, this.mine())
    this.tag(1, null)
    this.go(view)
  }
  mine() {
    const p = store.profile
    return { name: this.myName?.() ?? 'You', pfp: this.myPfp?.() ?? '', level: levelOf(p.xp).level, wins: p.wins, losses: p.losses, draws: p.draws, rank: p.seasonFights ? p.rp + 1 : 0, title: p.title }
  }
  tag(side, p) {
    this.el.querySelector(side ? '.tag.r' : '.tag.l').innerHTML = p ? `${face(p.pfp)}<div><b>${esc(p.name)}</b>${titleTag(p.title)}<p>${p.level ? `<em class="lvb">Level ${p.level}</em>` : ''}${divisionTag(p.rank) || `<span>${p.wins ?? 0}-${p.losses ?? 0}${p.draws === undefined ? '' : `-${p.draws}`}</span>`}</p></div>` : '<strong>?</strong>'
  }
  goBack() {
    if (this.view === 'main') return this.on.back()
    if (this.view === 'search') this.on.stop()
    this.go('main')
  }
  go(view) {
    this.view = view
    this.since = performance.now()
    this.offerBot = false
    this.key = ''
    this.draw()
  }
  // The server found nobody for a while.
  offer() {
    this.offerBot = true
    this.key = ''
    this.draw()
  }
  // Something in the room changed: redraw only what depends on it, and only when it is different.
  update() {
    if (this.isOpen && !this.revealing) this.draw()
  }
  tick() {
    if (this.revealing) return
    if (this.view === 'search') {
      const t = this.box.querySelector('.since')
      if (t) t.textContent = clock(performance.now() - this.since)
      if (Math.round((performance.now() - this.since) / 1000) % 2 === 0) play('radar')
    } else this.draw() // invitations run out
  }

  // Why online fights are off. A release in progress is not a lost connection.
  offline() {
    const stale = this.on.stale()
    if (stale === 'reload') return { title: 'Update ready', text: 'A new version of the game is out. Reload to fight online.', reload: true }
    if (stale) return { title: 'Updating', text: 'The game is being updated. Online fights will be back in a moment.' }
    return { title: 'No connection', text: 'Not connected yet. Trying again in the background…' }
  }
  reloadPlate() {
    return plate('f-gold', `${ICONS.bolt}<b>Reload</b><u class="go">${ICONS.arrow}</u>`, () => location.reload())
  }

  draw() {
    const online = this.on.online()
    const off = online ? null : this.offline()
    const cup = online ? cupOf(store.profile) : null
    if (this.view === 'main') {
      if (!this.fresh(`main${online}${off?.title}${cup?.fight}${store.profile.cup < CUP.length}`)) return
      this.box.innerHTML = '<h2>Find a fight</h2>'
      const row = (cls, icon, name, sub, fn, i) => {
        const b = plate(cls, `${icon}<b>${name}<small>${sub}</small></b><u class="go">${ICONS.arrow}</u>`, fn, i)
        this.box.append(b)
        return b
      }
      row('f-red', ICONS.bolt, 'Quick match', cup ? cupText(cup) : 'Someone near your level', () => this.on.quick(), 0)
      if (!off?.reload) { // no use then, and Reload has to fit on a phone held sideways
        row('f-blue', ICONS.people, 'From server', 'Pick someone in this gym', () => this.go('server'), 2)
        row('f-grey', ICONS.friends, 'VS friend', 'Friends in this gym', () => this.go('friends'), 4)
      }
      if (off) {
        this.box.append(el('p', 'off', off.text))
        if (off.reload) this.box.append(this.reloadPlate())
      } else this.cupSwitch(cup)
      return
    }
    if (this.view === 'search') {
      if (!this.fresh(`search${online}${off?.title}${this.offerBot}${cup?.fight}`)) return
      const bot = !online || this.offerBot
      this.box.innerHTML = `<h2>${online ? 'Looking for an opponent' : off.title}</h2>${online ? '<div class="radar"><i></i><i></i><i></i><span class="since">0:00</span></div>' : ''}<p class="off">${online ? (bot ? 'No good match yet. Spar with a bot at your level while we keep looking?' : 'Finding someone near your level.') : `${off.text} You can still fight a bot.`}</p>${cup ? `<p class="cup-line">${cupText(cup)}</p>${cupPips(cup)}` : ''}`
      if (off?.reload) this.box.append(this.reloadPlate())
      if (bot) this.box.append(plate('f-gold', `${ICONS.bot}<b>${online ? 'Spar with a bot' : 'Fight a bot'}</b><u class="go">${ICONS.arrow}</u>`, () => this.on.bot(), 2))
      this.box.append(plate('f-grey', `${ICONS.back}<b>Cancel</b>`, () => this.goBack()))
      if (cup) this.cupSwitch(cup)
      return
    }
    this.drawPeople(online)
  }
  // Nobody has to play the Rookie Cup. Skipping keeps what was reached, so it can be picked up again.
  cupSwitch(cup) {
    if (store.profile.cup >= CUP.length) return
    const b = button(cup ? 'Skip the Rookie Cup' : 'Back to the Rookie Cup', 'cup-skip', async () => {
      b.disabled = true
      const r = await store.act('skipCup', { off: !!cup })
      if (r.ok) this.notice(cup ? 'Rookie Cup skipped. You can come back to it here.' : 'Welcome back to the Rookie Cup')
      else b.disabled = false
      this.update()
    })
    this.box.append(b)
  }
  fresh(key) {
    if (this.key === key) return false
    this.key = key
    return true
  }
  drawPeople(online) {
    const friends = this.view === 'friends'
    const now = performance.now()
    const list = online ? this.on.people(friends) : []
    const state = (p) => (p.fight ? 'watch' : (this.invited.get(p.id) ?? 0) > now ? 'sent' : p.busy ? 'busy' : 'free')
    if (!this.fresh(`${this.view}${online}${online ? '' : this.offline().title}${list.map((p) => [p.id, p.name, p.pfp, p.level, p.wins, p.losses, p.rank, p.crown, state(p)].join()).join('|')}`)) return
    const top = this.box.querySelector('.people')?.scrollTop ?? 0
    this.box.innerHTML = `<header></header>`
    const b = plate('p-mini', ICONS.back, () => this.goBack())
    b.setAttribute('aria-label', 'Back')
    this.box.firstChild.append(b, el('h2', friends ? '' : 'blue', friends ? 'VS friend' : 'From server'))
    const rows = el('div', 'people')
    for (const p of list) {
      const s = state(p)
      const row = el('div', 'person', `<div class="card1">${face(p.pfp)}<div><b>${p.crown ? '👑 ' : ''}${esc(p.name)}</b><p><em class="lvb">Level ${p.level}</em><span>${p.wins}-${p.losses}</span>${divisionTag(p.rank)}</p></div></div>`)
      if (s === 'watch') row.append(plate('i-red', `${ICONS.eye}<b>Watch</b>`, () => this.on.watch(p.fight)))
      else {
        const act = plate(s === 'free' ? 'i-blue' : 'i-grey', `${ICONS.plane}<b>${s === 'sent' ? 'Invited' : s === 'busy' ? 'Busy' : 'Invite'}</b>`, () => this.invite(p))
        act.disabled = s !== 'free'
        row.append(act)
      }
      rows.append(row)
    }
    if (!list.length) rows.append(el('p', 'off', !online ? this.offline().text : friends ? 'None of your friends are in this gym yet. Invite them from the Bloxity menu and they will show up here.' : 'You are the only one here right now. Try a quick match.'))
    this.box.append(rows)
    rows.scrollTop = top
  }
  async invite(p) {
    play('invite')
    this.invited.set(p.id, performance.now() + 15000)
    this.draw()
    if (!(await this.on.invite(p.id))) {
      this.invited.delete(p.id)
      play('declined')
      this.notice(`${p.name} is busy`)
      this.update()
    }
  }
  declined(name) {
    const p = this.on.people(false).find((x) => x.name === name)
    if (p) this.invited.delete(p.id)
    play('declined')
    this.notice(`${name} declined`)
    this.update()
  }
  notice(text) {
    this.el.querySelector('.told')?.remove()
    const n = el('div', 'told', esc(text))
    n.addEventListener('animationend', () => n.remove())
    this.el.append(n)
  }

  // The opponent steps out of the shadow: VS, 3, 2, 1. Resolves false when the screen was left.
  // note: one line under VS, such as the Rookie Cup fight or a rivalry.
  async reveal(people, onCount, note = '') {
    this.revealing = true
    this.view = 'main'
    this.invited.clear()
    this.el.classList.add('found')
    this.tag(0, people[0])
    this.tag(1, people[1])
    const told = this.vs.querySelector('small')
    told.classList.toggle('hidden', !note)
    told.textContent = note
    const n = this.vs.querySelector('em')
    n.textContent = ''
    this.vs.classList.remove('hidden')
    play('slamIn')
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    await wait(650)
    for (const i of [3, 2, 1]) {
      if (!this.revealing) return false
      n.textContent = i
      n.classList.remove('hit')
      void n.offsetWidth
      n.classList.add('hit')
      play('count', { rate: 1 + (3 - i) * 0.12 })
      onCount?.(i)
      await wait(700)
    }
    if (this.revealing) play('countGo')
    return this.revealing
  }
}
// Kept out of the class so the screen has no idea where names come from.
export function identify(v, name, pfp) {
  v.myName = name
  v.myPfp = pfp
}
