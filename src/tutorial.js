import * as audio from './audio.js'
import { LocalSession } from './fight/session.js'
import { BODY_KICK, CROSS, HEAD, HEAD_KICK, JAB, LEG_KICK, MOVES } from './shared/moves.js'
import { ATTACK, IDLE, NO_INPUT, packInput, step as tick } from './shared/sim.js'
import { store } from './store.js'
import { button, el } from './ui/dom.js'
import { cap, touching } from './ui/keys.js'
import { layout } from './ui/layout.js'

// The playable tutorial: one control at a time, in the real cage with the real rules, against a
// partner who only does what the lesson needs. Nobody can lose, tire or run out of time in it, and
// nothing in it counts for the profile.
//   need: buttons lit up on touch screens   show: controls drawn on the card
//   goal: how often, or one mark per control   hit(e, me): does this event count (or which mark)
//   foe: the strike the partner throws, slowly and announced
const KICKS = [LEG_KICK, BODY_KICK, HEAD_KICK]
const FINISH = [JAB, CROSS, HEAD_KICK]
const LESSONS = [
  { title: 'Get close', show: ['move'], need: ['joy'], goal: 1, text: () => (touching() ? 'Push the stick right to walk up to your partner.' : 'Hold D to walk up to your partner.'), near: true },
  { title: 'Jab', show: ['jab'], need: ['jab'], goal: 3, strikes: [JAB], text: () => 'Your fastest punch. Land 3.' },
  { title: 'Cross', show: ['cross'], need: ['cross'], goal: 2, strikes: [CROSS], text: () => 'Slower, but it hurts more. Land 2.' },
  { title: 'Your first combo', show: ['jab', 'cross'], need: ['jab', 'cross'], goal: 2, combo: true, text: () => 'Jab, then cross right away. Do it 2 times.' },
  { title: 'Kicks', show: ['leg', 'body', 'head'], need: ['lk', 'bk', 'hk'], goal: 3, strikes: KICKS, each: true, text: () => 'Land one of each: leg, body and head.' },
  { title: 'Block punches', show: ['guardHead'], need: ['block'], goal: 2, foe: CROSS, text: () => (touching() ? 'Hold BLOCK. Let 2 punches hit your guard.' : 'Hold SHIFT. Let 2 punches hit your guard.') },
  { title: 'Block body kicks', show: ['guardBody'], need: ['block'], goal: 2, foe: BODY_KICK, text: () => (touching() ? 'Hold BLOCK and slide your thumb down. Stop 2 kicks.' : 'Hold C. Stop 2 kicks.') },
  { title: 'Knock them out', show: ['jab', 'cross', 'head'], need: ['jab', 'cross', 'hk'], goal: 3, finish: true, text: () => 'Jab, cross, head kick, one right after the other!' },
]
const CHEERS = ['Nice!', 'Great!', 'That’s it!', 'Perfect!']
const REST = 1.1 // seconds of praise between lessons

class LessonSession extends LocalSession {
  constructor(lesson) {
    super({ seed: 1, bot: {} })
    this.lesson = lesson
    this.state.phase = 'fight'
    // Close enough that both are in view beside the card on a phone, too far to hit.
    this.state.f[0].x = -1.4
    this.state.f[1].x = 1.4
    this.remember(this.state)
  }
  tick(input, ev) {
    const s = this.state
    if (s.phase === 'over') return
    this.remember(s)
    ev.push(...tick(s, input, this.lesson.partner(s)))
    if (s.phase === 'over') return
    s.clock = 1800
    for (const f of s.f) {
      f.hp = [100, 100, 100]
      f.sta = f.guard = 100
      f.rocked = 0
    }
    // Only the full combo ends it.
    const me = s.f[0]
    if (this.lesson.now?.finish && me.st === ATTACK && me.move === HEAD_KICK && me.link === 3) s.f[1].hp[HEAD] = 1
  }
}

export function installTutorial(game, ui) {
  const { show, menu } = game
  let done = false // this visit
  let running = null

  // New players only: nobody who has already finished a fight.
  game.wantsTutorial = () => !done && !store.profile.fights
  game.tutorial = async (auto = false) => {
    if (running || game.busy) return
    done = true
    game.busy = true
    menu.close()
    const people = [game.me(), { ...game.foeOf(0), name: 'Partner', nick: '' }]
    await game.dressFighters(people)
    game.lobby.leave()
    game.setMode('fight')
    game.busy = false
    const lesson = (running = new Lesson(ui, game, auto, (how) => {
      lesson.result = how
      show.stop()
    }))
    const session = new LessonSession(lesson)
    lesson.session = session
    const update = game.onUpdate
    game.onUpdate = (dt) => {
      update?.(dt)
      lesson.update(dt)
    }
    await show.run({ people, me: 0, late: true, session: () => session, onStart: (f) => game.onFightStart?.(f, { bot: true }), onEvent: (e) => lesson.on(e) })
    game.onUpdate = update
    lesson.dispose()
    running = null
    if (!lesson.result) return // something else took the screen, such as an online fight
    game.onFightEnd?.()
    game.toLobby()
    if (lesson.result === 'done') menu.open('learn', true)
    else if (lesson.result === 'skip') menu.toast('You can find this again under LEARN')
  }
}

class Lesson {
  constructor(ui, game, auto, end) {
    this.ui = ui
    this.game = game
    this.frameT = 0
    this.auto = auto
    this.end = end
    this.i = -1
    this.rest = 0
    this.wait = 0
    this.overT = 0
    this.el = el('div', 'lesson', '<header><small></small><h2></h2></header><div class="caps"></div><p></p><div class="marks"></div><em></em>')
    this.el.setAttribute('aria-live', 'polite')
    this.el.querySelector('header').append(button('Skip tutorial', 'quiet', () => this.end('skip')))
    ui.append(this.el)
    document.body.dataset.lesson = ''
    this.next()
  }
  part(q) {
    return this.el.querySelector(q)
  }

  next() {
    this.i++
    this.now = LESSONS[this.i]
    this.marks = Array(this.now.goal).fill(false)
    this.last = 0
    this.misses = 0
    this.wait = 75 // ticks until the partner's first strike
    this.el.classList.remove('good', 'now')
    this.hint('')
    this.draw()
  }
  draw() {
    const L = this.now
    this.touch = touching()
    this.part('small').textContent = `Lesson ${this.i + 1} of ${LESSONS.length}`
    this.part('h2').textContent = L.title
    this.part('p').textContent = L.text()
    // One control per mark: the mark sits on the control. Otherwise dots count the repeats.
    const own = L.each || L.finish
    this.part('.caps').innerHTML = L.show.map((id, k) => `<span class="cap ${own && this.marks[k] ? 'ok' : ''}">${cap(id)}</span>`).join(L.combo || L.finish ? '<b>›</b>' : '')
    this.part('.marks').innerHTML = own || L.goal < 2 ? '' : this.marks.map((m) => `<i class="${m ? 'ok' : ''}"></i>`).join('')
    for (const b of this.ui.querySelectorAll('.ft-btn, .ft-joy')) b.classList.toggle('need', L.need.some((n) => b.classList.contains(n === 'joy' ? 'ft-joy' : n)))
  }
  // Keeps both fighters in full view between the card and the bottom of the screen.
  frame() {
    const { cam, frameFight } = this.game
    frameFight()
    cam.whole = !layout.compact // there the card stands beside the fighters
    if (layout.compact) return
    cam.safe.top = (this.el.getBoundingClientRect().bottom + 6) / window.innerHeight
    if (!touching()) cam.safe.bottom = 0.03
  }
  hint(text) {
    this.part('em').textContent = text
  }
  mark(k) {
    if (this.rest > 0 || this.marks[k]) return
    this.marks[k] = true
    this.hint('')
    this.draw()
    audio.play('tick', { gain: 1.4, rate: 1 + 0.15 * this.marks.filter(Boolean).length })
    if (this.marks.every(Boolean)) this.pass()
  }
  count() {
    this.mark(this.marks.indexOf(false))
  }
  pass() {
    if (this.now.finish) return // the knockout ends the last one
    this.rest = REST
    this.el.classList.remove('now')
    this.el.classList.add('good')
    this.part('h2').textContent = CHEERS[this.i % CHEERS.length]
    this.hint('')
    audio.play('coin')
  }

  // What the partner does this tick.
  partner(s) {
    const [me, foe] = s.f
    const L = this.now
    if (!L.foe || this.rest > 0) return NO_INPUT
    const dx = me.x - foe.x
    const dz = me.z - foe.z
    const d = Math.hypot(dx, dz) || 1
    if (s.stop === 0) this.wait--
    const near = d < 1.6
    this.el.classList.toggle('now', near && this.wait < 24 && foe.st !== ATTACK)
    if (near && this.wait <= 0 && foe.st === IDLE) {
      this.wait = 80
      return packInput(0, 0, 0, L.foe)
    }
    if (!near) this.wait = Math.max(this.wait, 30)
    return near ? NO_INPUT : packInput(dx / d, dz / d)
  }

  on(e) {
    const L = this.now
    if (this.rest > 0) return
    if (e.k === 'miss' && e.i === 0) return this.hint('Too far away. Step closer.')
    if (L.foe) {
      if (((e.k === 'blocked' || e.k === 'guardBreak') && e.i === 1) || (e.k === 'perfect' && e.i === 0)) this.count()
      else if (e.k === 'hit' && e.i === 1) this.hint(L.foe === CROSS ? 'Hold it down before the punch comes.' : touching() ? 'Lower! Slide down while you hold BLOCK.' : 'That one goes to the body: hold C.')
      return
    }
    if (e.k !== 'hit' || e.i !== 0) return
    const before = e.combo > 1 ? this.last : 0
    this.last = e.m
    if (L.each) {
      const k = L.strikes.indexOf(e.m)
      if (k >= 0) this.mark(k)
    } else if (L.strikes) {
      if (L.strikes.includes(e.m)) this.count()
      else this.hint(`That was a ${MOVES[e.m].name.toLowerCase()}. Try the ${L.title.toLowerCase()}.`)
    } else if (L.combo) {
      if (e.m === CROSS && before === JAB) this.count()
      else if (e.m === CROSS) this.hint('Jab first, then cross right away.')
    } else if (L.finish) {
      const k = FINISH.indexOf(e.m)
      const flows = k === 0 || (k > 0 && before === FINISH[k - 1] && this.marks[k - 1])
      this.marks = FINISH.map((_, n) => flows && n <= k)
      this.draw()
      if (!flows) this.hint('Start with the jab, then cross, then head kick.')
    }
  }

  update(dt) {
    const s = this.session?.state
    if (!s || this.result) return
    if ((this.frameT -= dt) <= 0) {
      this.frameT = 0.3
      this.frame()
    }
    if (this.touch !== touching()) this.draw() // a finger or the mouse took over
    // The saved profile arrived late and this player is not new.
    if (this.auto && this.i === 0 && store.profile.fights) return this.end('known')
    if (s.phase === 'over') {
      this.el.classList.add('good', 'over')
      this.part('h2').textContent = 'Knockout!'
      this.hint('')
      if ((this.overT += dt) > 2.4) this.end('done')
      return
    }
    if (this.rest > 0) {
      this.rest -= dt
      if (this.rest <= 0) this.next()
      return
    }
    if (this.now.near) {
      const [a, b] = s.f
      if (Math.hypot(a.x - b.x, a.z - b.z) < 1.6) this.count()
    }
  }
  dispose() {
    this.el.remove()
    this.game.cam.whole = false
    this.game.frameFight()
    delete document.body.dataset.lesson
    for (const b of this.ui.querySelectorAll('.need')) b.classList.remove('need')
  }
}
