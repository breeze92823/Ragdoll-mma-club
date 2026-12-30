import * as audio from './audio.js'
import { LocalSession } from './fight/session.js'
import { BODY_KICK, CROSS, DODGE, HEAD, HEAD_KICK, JAB, LEG_KICK, MOVES, RAGE_STRIKE, TICK_RATE, isCross } from './shared/moves.js'
import { ATTACK, DODGING, IDLE, NO_INPUT, inPress, packInput, step as tick, withoutPress } from './shared/sim.js'
import { store } from './store.js'
import { button, el } from './ui/dom.js'
import { cap, touching } from './ui/keys.js'
import { layout } from './ui/layout.js'

// The playable tutorial: one control at a time, in the real cage with the real rules, against a
// partner who only does what the lesson needs. Nobody can lose, tire or run out of time in it, and
// nothing in it counts for the profile. Practice is the same thing without an end: a list of combos
// to try, and a partner who stands, blocks or attacks.
//   need: buttons lit up on touch screens   show: controls drawn on the card
//   goal: how often   each: one mark per strike   seq: strikes that have to follow each other
//   partner: 'stand', 'guard' (always up), or the strike it throws, announced; power: a held one
const KICKS = [LEG_KICK, BODY_KICK, HEAD_KICK]
const FINISH = [JAB, CROSS, HEAD_KICK]
const same = (want, got) => want === got || (want === CROSS && isCross(got))
const LESSONS = [
  { title: 'Get close', show: ['move'], need: ['joy'], goal: 1, text: () => (touching() ? 'Push the stick right to walk up to your partner.' : 'Hold D to walk up to your partner.'), near: true },
  { title: 'Punch', show: ['jab', 'cross'], need: ['punch'], goal: 2, each: [JAB, CROSS], text: () => (touching() ? 'Tap PUNCH for a jab, tap again for a cross.' : 'Land a jab, and land a cross.') },
  { title: 'Your first combo', show: ['jab', 'cross'], need: ['punch'], goal: 2, seq: [JAB, CROSS], text: () => (touching() ? 'Two quick taps. Do it 2 times.' : 'Jab, then cross right away. Do it 2 times.') },
  { title: 'Kicks', show: ['leg', 'body', 'head'], need: ['kick'], goal: 3, each: KICKS, text: () => (touching() ? 'Swipe KICK down, tap it, then swipe it up.' : 'Land one of each: leg, body and head.') },
  { title: 'Block punches', show: ['guardHead'], need: ['block'], goal: 2, partner: CROSS, block: true, text: () => (touching() ? 'Hold BLOCK. Let 2 punches hit your guard.' : 'Hold SHIFT. Let 2 punches hit your guard.') },
  { title: 'Block body kicks', show: ['guardBody'], need: ['block'], goal: 2, partner: BODY_KICK, block: true, text: () => (touching() ? 'Hold BLOCK and slide your thumb down. Stop 2 kicks.' : 'Hold C. Stop 2 kicks.') },
  { title: 'Dodge', show: ['dodge'], need: ['dodge'], goal: 2, partner: CROSS, power: true, slip: true, text: () => (touching() ? 'Wait for the red flash, then tap DODGE.' : 'Wait for the red flash, then press F.') },
  { title: 'Power hit', show: ['power'], need: ['punch'], goal: 2, partner: 'guard', smash: true, text: () => (touching() ? 'Hold PUNCH until your glove glows, then let go.' : 'Hold the cross until your glove glows, then let go.') },
  { title: 'Knock them out', show: ['jab', 'cross', 'head'], need: ['punch', 'kick'], goal: 3, seq: FINISH, finish: true, text: () => (touching() ? 'PUNCH, PUNCH, then swipe KICK up. Quick!' : 'Jab, cross, head kick, one right after the other!') },
]
const DRILLS = [
  { title: 'One, two', show: ['jab', 'cross'], seq: [JAB, CROSS], text: () => 'The start of everything.' },
  { title: 'Head hunter', show: ['jab', 'cross', 'head'], seq: FINISH, text: () => 'The strongest combo. It rocks almost anyone.' },
  { title: 'High and low', show: ['jab', 'cross', 'body'], seq: [JAB, CROSS, BODY_KICK], text: () => 'Ends under a high guard.' },
  { title: 'Chop them down', show: ['leg', 'cross', 'head'], seq: [LEG_KICK, CROSS, HEAD_KICK], text: () => 'A slow opponent cannot run away.' },
  { title: 'Guard breaker', show: ['power', 'jab'], partner: 'guard', smash: true, text: () => 'A power hit opens any guard.' },
  { title: 'Slip and rip', show: ['dodge', 'cross'], partner: CROSS, power: true, counter: true, text: () => 'Dodge the glowing punch, then hit back: a counter.' },
  { title: 'Rage strike', show: ['rage'], rage: true, text: () => 'The meter stays full here. Nothing stops it but a dodge.' },
].map((d) => ({ goal: 1, need: ['punch', 'kick', 'block', 'dodge', 'rage'], ...d }))
const PARTNERS = [['', 'as needed'], ['stand', 'stands'], ['guard', 'blocks'], [CROSS, 'attacks']]
const DODGE_NOW = () => (touching() ? 'Tap DODGE now!' : 'Press F now!')
const CHEERS = ['Nice!', 'Great!', 'That’s it!', 'Perfect!']
// The dodge lesson: red shows only while a dodge works, this many ticks into the held punch. Time
// stands still there until the first dodge, and runs this slowly for the next one.
const RED_AT = 12
const SLOW = 0.2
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
  update(dt, readInput) {
    if (this.paused || !this.lesson.now?.slip) return super.update(dt, readInput)
    const speed = this.lesson.speed(this.state)
    if (speed > 0) return super.update(dt * speed, readInput)
    // Time stands still until the player dodges.
    const ev = []
    const input = readInput ? readInput() : NO_INPUT
    if (inPress(input) === DODGE) {
      this.acc = 0
      this.tick(input, ev)
    } else if (inPress(input)) this.lesson.hint(DODGE_NOW())
    return ev
  }
  tick(input, ev) {
    const s = this.state
    if (s.phase === 'over') return
    if (this.lesson.now?.slip) input = this.lesson.only(s, input)
    this.remember(s)
    ev.push(...tick(s, input, this.lesson.partner(s)))
    if (s.phase === 'over') return
    s.clock = 1800
    for (const f of s.f) {
      f.hp = [100, 100, 100]
      f.sta = f.guard = 100
      f.rocked = 0
      f.rage = 0
    }
    if (this.lesson.now?.rage) s.f[0].rage = 100
    // Only the full combo ends it.
    const me = s.f[0]
    if (this.lesson.now?.finish && me.st === ATTACK && me.move === HEAD_KICK && me.link === 3) s.f[1].hp[HEAD] = 1
    if (this.lesson.now?.slip) {
      this.lesson.flash(s)
      // On a slow device several ticks run in one frame: none may run past the red flash.
      if (this.lesson.speed(s) < 1) this.acc = Math.min(this.acc, 0.99 / TICK_RATE)
    }
  }
}

export function installTutorial(game, ui) {
  const { show, menu } = game
  let done = false // this visit
  let running = null

  // New players only: nobody who has already finished a fight.
  game.wantsTutorial = () => !done && !store.profile.fights
  game.practice = () => game.tutorial(false, true)
  game.tutorial = async (auto = false, drills = false) => {
    if (running || game.busy) return
    if (!drills) done = true
    game.busy = true
    menu.close()
    const people = [game.me(), { ...game.foeOf(0), name: 'Partner', nick: '' }]
    await game.dressFighters(people)
    game.lobby.leave()
    game.setMode('fight')
    game.busy = false
    const lesson = (running = new Lesson(ui, game, auto, drills, (how) => {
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
    game.home()
    if (lesson.result === 'done') menu.open('learn', true)
    else if (lesson.result === 'skip' && !drills) menu.toast('You can find this again under LEARN')
  }
}

class Lesson {
  constructor(ui, game, auto, drills, end) {
    this.drills = drills
    this.list = drills ? DRILLS : LESSONS
    this.mode = 0 // practice: which of PARTNERS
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
    this.el.querySelector('header').append(button(drills ? 'Leave' : 'Skip tutorial', 'quiet', () => this.end('skip')))
    if (drills) {
      const row = el('div', 'drill')
      const who = button('', 'quiet', () => {
        this.mode = (this.mode + 1) % PARTNERS.length
        name()
      })
      const name = () => (who.firstChild.textContent = `Partner ${PARTNERS[this.mode][1]}`)
      name()
      row.append(who, button('Next combo', 'quiet', () => this.next()))
      this.el.append(row)
    }
    ui.append(this.el)
    document.body.dataset.lesson = ''
    this.next()
  }
  part(q) {
    return this.el.querySelector(q)
  }

  next() {
    this.i = (this.i + 1) % this.list.length
    this.now = this.list[this.i]
    this.step = 0 // how much of `seq` is done
    this.rest = 0
    this.marks = Array(this.now.goal).fill(false)
    this.dodged = false // the last punch was dodged: the next one does not wait
    this.wait = 75 // ticks until the partner's first strike
    this.el.classList.remove('good', 'now')
    this.hint('')
    this.draw()
  }
  draw() {
    const L = this.now
    this.touch = touching()
    this.part('small').textContent = `${this.drills ? 'Combo' : 'Lesson'} ${this.i + 1} of ${this.list.length}`
    this.part('h2').textContent = L.title
    this.part('p').textContent = L.text()
    // One control per mark: the mark sits on the control. Otherwise dots count the repeats.
    const own = L.each || (L.seq && (L.finish || this.drills))
    const lit = (k) => (L.each ? this.marks[k] : this.step > k || this.marks.every(Boolean))
    this.part('.caps').innerHTML = L.show.map((id, k) => `<span class="cap ${own && lit(k) ? 'ok' : ''}">${cap(id === 'cross' && touching() ? 'jab' : id)}</span>`).join(L.seq || L.counter ? '<b>›</b>' : '')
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

  // The dodge lesson. Red: the punch is so close that a dodge started now gets out of its way.
  red(s) {
    const [me, foe] = s.f
    return foe.st === ATTACK && foe.hit === 0 && me.st !== DODGING && (foe.heavy > 0 || foe.charge >= RED_AT)
  }
  speed(s) {
    return this.rest > 0 || !this.red(s) ? 1 : this.dodged ? SLOW : 0
  }
  flash(s) {
    const on = this.rest <= 0 && this.red(s)
    if (on === this.el.classList.contains('now')) return
    this.el.classList.toggle('now', on)
    document.body.dataset.lesson = on ? 'dodge' : ''
    if (this.rest > 0) return
    this.part('h2').textContent = on ? 'Dodge now!' : this.now.title
    this.hint(on ? DODGE_NOW() : '')
    if (on) audio.play('tick', { gain: 1.6, rate: 1.8 })
  }
  // Nothing but the dodge, so that no strike or step is in its way when the punch comes.
  only(s, input) {
    if (this.rest > 0) return input
    const press = inPress(input)
    const coming = s.f[1].st === ATTACK && s.f[1].hit === 0
    if (press === DODGE) {
      if (this.red(s)) return input
      this.hint('Too early. Wait for the red flash.')
    } else if (press) this.hint('Only dodge this time.')
    if (coming) return NO_INPUT
    return press === DODGE ? input : withoutPress(input)
  }

  // What the partner does this tick.
  partner(s) {
    const [me, foe] = s.f
    const L = this.now
    const does = (this.drills && PARTNERS[this.mode][0]) || L.partner || 'stand'
    // A held strike is seen through to its end.
    if (foe.st === ATTACK && L.power && !foe.heavy) {
      if (!L.slip) this.el.classList.toggle('now', foe.charge >= 4)
      return packInput(0, 0, 0, 0, 1)
    }
    if (foe.st === ATTACK && foe.heavy) return NO_INPUT
    if (does === 'guard') {
      this.el.classList.remove('now')
      return packInput(0, 0, 1)
    }
    if (does === 'stand' || this.rest > 0) {
      this.el.classList.remove('now')
      return NO_INPUT
    }
    const dx = me.x - foe.x
    const dz = me.z - foe.z
    const d = Math.hypot(dx, dz) || 1
    if (s.stop === 0) this.wait--
    const near = d < 1.6
    this.el.classList.toggle('now', near && !L.power && !this.drills && this.wait < 24 && foe.st !== ATTACK)
    if (near && this.wait <= 0 && foe.st === IDLE && !(L.slip && (me.st === DODGING || me.dodgeT > 0))) {
      this.wait = 80
      return packInput(0, 0, 0, does, L.power ? 1 : 0)
    }
    if (!near) this.wait = Math.max(this.wait, 30)
    return near ? NO_INPUT : packInput(dx / d, dz / d)
  }

  on(e) {
    const L = this.now
    if (this.rest > 0) return
    if (e.k === 'miss' && e.i === 0) return this.hint('Too far away. Step closer.')
    if (L.block) {
      if (((e.k === 'blocked' || e.k === 'guardBreak') && e.i === 1) || (e.k === 'perfect' && e.i === 0)) this.count()
      else if (e.k === 'hit' && e.i === 1) this.hint(L.partner === CROSS ? 'Hold it down before the punch comes.' : touching() ? 'Lower! Slide down while you hold BLOCK.' : 'That one goes to the body: hold C.')
      return
    }
    if (L.slip || L.counter) {
      if (e.k === 'slip' && e.i === 0) {
        if (L.slip) {
          this.dodged = true
          this.count()
          if (this.rest <= 0) this.hint('Great! Once more, in slow motion.')
        } else this.hint('Now hit back!')
      } else if (L.counter && e.k === 'hit' && e.i === 0 && e.counter) this.count()
      else if (L.counter && e.k === 'dodge' && e.i === 0 && !this.el.classList.contains('now')) this.hint('Too early. Wait for the red flash.')
      else if (e.k === 'hit' && e.i === 1) {
        this.dodged = false // the next punch waits again
        this.hint(L.slip ? 'Too late. The next one waits for you.' : 'Dodge as soon as the card flashes.')
      }
      return
    }
    if (L.smash) {
      if (e.k === 'guardBreak' && e.i === 0) this.count()
      else if (e.k === 'blocked' && e.i === 0) this.hint('Hold it longer, until your glove glows.')
      return
    }
    if (e.k !== 'hit' || e.i !== 0) return
    if (L.rage) {
      if (e.m === RAGE_STRIKE) this.count()
      return
    }
    if (L.each) {
      const k = L.each.findIndex((m) => same(m, e.m))
      if (k >= 0) this.mark(k)
      return
    }
    if (!L.seq) return
    // Strikes that have to flow into each other.
    if (same(L.seq[this.step], e.m) && (this.step === 0 || e.combo > 1)) this.step++
    else {
      if (e.m !== L.seq[0] || this.step > 1) this.hint(`Start with the ${MOVES[L.seq[0]].name.toLowerCase()}, then ${L.seq.slice(1).map((m) => MOVES[m].name.toLowerCase()).join(', then ')}.`)
      this.step = same(L.seq[0], e.m) ? 1 : 0
    }
    if (this.step > 0) this.hint('')
    if (this.step >= L.seq.length) {
      if (L.finish) return this.draw()
      this.step = 0
      this.count()
    }
    this.draw()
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
