import { buildDefaultCharacter, disposeCharacter } from './avatar/character.js'
import { buildAvatar, myLook } from './avatar/build.js'
import { walkOf } from './avatar/clips.js'
import * as audio from './audio.js'
import * as bloxity from './bloxity.js'
import { createArena } from './arena/arena.js'
import { Fighter } from './fight/fighter.js'
import { Effects } from './fight/impact.js'
import { FightCamera } from './fight/camera.js'
import { LocalSession } from './fight/session.js'
import { DEFAULT_GEAR } from './fight/gear.js'
import { buildCastMember, gearOf } from './fight/cast.js'
import { Referee } from './fight/referee.js'
import { strike } from './fight/controls.js'
import { Lobby } from './lobby.js'
import { Show } from './show.js'
import { store } from './store.js'
import { LADDER, ladderAt } from './shared/ladder.js'
import { DIVISIONS, careerLevel, divisionOf } from './shared/progress.js'
import { item, modsFor } from './shared/economy.js'
import { JAB } from './shared/moves.js'
import { botFor } from './shared/replay.js'
import { Hud } from './ui/hud.js'
import { Cards } from './ui/cards.js'
import { Menu } from './ui/menu.js'
import { button, el } from './ui/dom.js'
import { createFightTouch } from './ui/fightTouch.js'
import { installLayout, layout, onLayout } from './ui/layout.js'
import { installTouch } from './touch.js'
import { gearFor } from './people.js'
import { installOnline } from './online.js'
import { installPlatform } from './platform.js'
import { installTutorial } from './tutorial.js'
import { MenuStage } from './menuStage.js'
import { installArt } from './ui/art.js'
import { Home, dailyReady } from './ui/home.js'
import { createKeyPanel } from './ui/keyPanel.js'
import { Versus, cupText, identify } from './ui/versus.js'
import './ui/ui.css'
import './ui/home.css'

// Moves the player between the places: main menu ('menu'), multiplayer screen ('versus'), the gym to
// walk around in ('lobby') and the arena ('fight').
export function createGame(stage) {
  const ui = el('div')
  ui.id = 'ui'
  document.body.append(ui)
  installLayout()
  installTouch()
  const lobby = new Lobby(stage, stage.renderer)
  installArt()
  const menu = new Menu(ui, {
    fight: () => game.multiplayer(), career: (step) => game.career(step), tutorial: () => game.tutorial(), practice: () => game.practice(), action: () => lobby.act(), home: () => game.wipe(() => game.home()),
    gear: (slot) => game.showGear(slot), reward: () => menuStage.cheer('BOTH_UP'), cashAt: () => (home.visible ? home.cash : null),
  })
  const open = (id) => () => menu.open(id)
  const home = new Home(ui, {
    fight: () => {
      audio.play('slamIn', { gain: 0.8 })
      menuStage.flurry(true)
      game.multiplayer()
    },
    gym: () => game.wipe(() => game.gym()),
    ranked: open('ranked'), career: open('career'), fighter: open('fighter'), missions: open('missions'), learn: open('learn'), shop: open('shop'), pass: open('pass'), daily: open('daily'), spin: open('missions'),
  })
  menu.onDots = (d) => {
    for (const [id, on] of Object.entries(d)) home.dot(id, on)
  }
  menu.refresh(store.profile)
  const hud = new Hud(ui)
  const touchUi = createFightTouch(ui)
  const keyPanel = createKeyPanel(ui)
  const cards = new Cards(ui)
  const arena = createArena(stage.renderer)
  const cam = new FightCamera(stage.camera)
  const effects = new Effects(arena.scene)
  const fighters = [new Fighter(arena.scene, 0), new Fighter(arena.scene, 1)]
  const referee = new Referee(arena.scene)
  fighters[0].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.red)
  fighters[1].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.blue)
  referee.setCharacter(buildDefaultCharacter(), null)
  const menuStage = new MenuStage({ stage, arena, effects, fighters, referee })
  const show = new Show({ stage, arena, cam, effects, fighters, referee, hud, cards, touchUi, keyPanel })
  lobby.onAction = (a) => menu.setAction(a)

  // Keep both fighters inside what the HUD, Bloxity's bars and the thumbs leave free.
  const frameFight = () => {
    const touching = document.body.classList.contains('touch-ui')
    if (layout.portrait) {
      cam.safe.top = (layout.topAll + 124) / layout.h
      cam.safe.bottom = touching ? Math.min(0.34, 190 / layout.h) : 0.04
    } else {
      cam.safe.top = 0.02
      cam.safe.bottom = layout.compact ? 0.2 : 0.1
    }
  }
  onLayout(frameFight)
  // Upright phones: the fighter stands above the buttons, wherever those begin.
  let floor = 0.67
  const measure = () => home.visible && layout.portrait && (floor = home.navTop / layout.h)
  onLayout(() => requestAnimationFrame(measure))
  menuStage.floor = () => floor
  // While down, a tap anywhere counts.
  window.addEventListener('pointerdown', () => hud.downShown && strike(JAB), { capture: true })

  let mode = ''
  const applyMode = (m) => {
    mode = m
    document.body.dataset.mode = m
    if (m !== 'menu' && m !== 'versus') menuStage.leave()
    if (m !== 'lobby' && lobby.active) lobby.leave()
    menu.show(m === 'lobby')
    home.show(m === 'menu')
    if (m === 'menu') measure()
    game.versus?.show(m === 'versus')
  }

  // How a person looks in a match: name, picture, body, gear and bought effects.
  const fxOf = (gear) => ({ ko: item(gear.ko), walkout: item(gear.walkout)?.fx ? item(gear.walkout) : null, pose: item(gear.pose)?.pose })
  const me = () => ({ name: bloxity.displayName() === 'Offline' ? 'You' : bloxity.displayName(), pfp: bloxity.getPfp(), look: myLook(), gear: store.profile.gear, colors: gearFor(store.profile.gear, 0), fx: fxOf(store.profile.gear), profile: store.profile })
  const foeOf = (step) => {
    const f = ladderAt(step)
    return { name: f.name, nick: f.nick, bot: true, fighter: f, cast: f.id, colors: gearOf(f.id), fx: { ko: null, walkout: step % 5 === 4 ? { fx: 'fire', color: '#ff6a1f' } : { fx: 'sparks', color: '#ffc46a' }, pose: ['RAISE_R', 'TAUNT', 'FLEX', 'BOTH_UP'][step % 4] } }
  }
  // setup: the server's { foe: { name, look }, fight }. In a cup everybody has won the fights before.
  const rookie = ({ foe, fight }) => {
    const cast = `rookie-${foe.look}`
    return { name: foe.name, cast, colors: gearOf(cast), wins: fight - 1, losses: 0, fx: { ko: null, walkout: { fx: 'sparks', color: '#ffc46a' }, pose: ['RAISE_R', 'TAUNT', 'FLEX', 'BOTH_UP'][foe.look % 4] } }
  }
  const worn = ['', '']
  const orders = [0, 0]
  async function dressFighters(people) {
    await Promise.all(people.map(async (p, i) => {
      const mine = ++orders[i]
      const key = p.cast ?? JSON.stringify(p.look)
      if (worn[i] === key) return fighters[i].setGear(p.colors)
      const root = p.cast ? await buildCastMember(p.cast) : await buildAvatar(p.look)
      if (mine !== orders[i]) return disposeCharacter(root) // somebody else is wanted by now
      worn[i] = key
      fighters[i].setCharacter(root, p.colors)
      const walk = p.cast ? null : await walkOf(p.look)
      if (mine === orders[i]) fighters[i].walkClip = walk
    }))
  }

  // A red slash crosses the screen; `fn` swaps what is behind it at the darkest moment.
  const slash = el('div', 'wipe')
  ui.append(slash)
  let wiping = false
  function wipe(fn) {
    if (wiping) return
    wiping = true
    audio.play('whoosh')
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      wiping = false
      return fn()
    }
    const x = (v) => ({ transform: `translateX(${v}%)` })
    slash.animate([x(-130), x(0)], { duration: 190, easing: 'ease-in', fill: 'forwards' }).onfinish = () => {
      wiping = false
      try {
        fn()
      } finally {
        // Two frames later, so a slow first draw stays hidden.
        requestAnimationFrame(() => requestAnimationFrame(() => slash.animate([x(0), x(130)], { duration: 230, easing: 'ease-out', fill: 'forwards' })))
      }
    }
  }

  let first = true
  let greeted = false
  const game = {
    menuStage, wipe, homeUi: home, lobby, menu, hud, arena, cam, effects, fighters, referee, show, cards, foeOf, me, fxOf, dressFighters, frameFight,
    get mode() {
      return mode
    },
    get fight() {
      return show.fight
    },
    // Nothing is going on that a challenge would interrupt.
    get idle() {
      return ['menu', 'versus', 'lobby'].includes(mode) && !this.busy && !this.versus?.revealing
    },
    // A window covers the picture behind it.
    get covered() {
      return menu.daily.isOpen || (mode === 'menu' && menu.isOpen && (layout.portrait || layout.compact))
    },
    setMode: applyMode, // platform.js wraps this to report screens

    async load() {
      stage.setScene(arena.scene)
      const [ref, mine] = await Promise.all([buildCastMember('referee'), buildAvatar(myLook()), dressFighters([me(), foeOf(0)])])
      referee.setCharacter(ref, null)
      lobby.setAvatar(mine)
      this.home()
      this.greet()
      ;(window.requestIdleCallback ?? setTimeout)(() => mode === 'menu' && menuStage.warm())
    },
    async refreshAvatar() {
      const mine = (this.avatarLoad = (this.avatarLoad ?? 0) + 1)
      const root = await buildAvatar(myLook())
      if (mine !== this.avatarLoad) return disposeCharacter(root) // a newer change won
      lobby.setAvatar(root)
      worn[0] = worn[1] = ''
      if (this.idle) dressFighters([me()])
    },

    // The main menu.
    home() {
      if (this.searching()) this.search(false) // nobody is pulled out of the menu by an old search
      show.stop()
      this.setMode('menu')
      menuStage.hub()
      dressFighters([me()])
      audio.music('lobby')
      audio.crowdLevel(0.16)
    },
    // Once a visit, and only when there is a reward to claim. Only the server knows that: without its
    // answer (or before a signed-in player's own save is there) nothing opens.
    async greet() {
      if (greeted) return
      greeted = true
      const t0 = performance.now()
      const known = () => !!store.remote && (store.saved || !bloxity.authState.user)
      while (!known() && mode === 'menu' && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 200))
      if (known() && mode === 'menu' && !menu.isOpen && dailyReady(store.profile)) menu.open('daily')
    },
    // The gym to walk around in.
    gym() {
      if (this.searching()) this.search(false)
      show.stop()
      this.setMode('lobby')
      lobby.enter()
      this.onLobby?.()
    },
    // FIGHT: find another player. search: start looking at once.
    multiplayer(search = false) {
      const enter = () => {
        if (this.busy) return
        show.stop()
        this.setMode('versus')
        menuStage.versus()
        dressFighters([me()])
        audio.music('lobby')
        audio.crowdLevel(0.08)
        identify(this.versus, () => me().name, () => me().pfp)
        this.versus.open()
        if (search) this.search(true)
      }
      if (mode === 'versus') enter()
      else wipe(enter)
    },
    // New gear is tried on by the fighter beside the panel.
    showGear(slot) {
      if (mode !== 'menu') return
      fighters[0].setGear(me().colors)
      if (slot === 'pose') menuStage.cheer(item(store.profile.gear.pose)?.pose)
      else if (slot === 'ko' || slot === 'walkout') {
        const fx = item(store.profile.gear[slot])
        if (fx?.fx) effects.burst(fx.fx, { x: 0, y: 1.1, z: 0 }, fx.color, 0.7)
      } else menuStage.flurry()
    },

    // After a bot fight: back to the search if one is running, else the next step of the ladder.
    fightNext() {
      if (this.searching()) return this.multiplayer(true)
      this.career(store.profile.step < LADDER.length ? store.profile.step : Math.floor(Math.random() * LADDER.length))
    },
    career(step) {
      return this.botFight(step)
    },

    // A bot about as good as the player, while the search goes on.
    spar() {
      return this.botFight(null)
    },

    // step: who from the career ladder; null: sparring; 'cup': the Rookie Cup. The server picks the
    // last two.
    async botFight(step) {
      if (this.busy) return
      this.busy = true
      menu.close()
      const cup = step === 'cup'
      const spar = step === null
      let setup
      try {
        setup = this.beginBot ? await this.beginBot(step) : null
      } catch {
        setup = null
      }
      if (cup && !setup) {
        this.busy = false // a real opponent was found at the last moment, or the connection is gone
        return
      }
      if (cup) step = setup.step
      // No server after all: the next career fighter.
      if (spar) step = setup ? setup.step : Math.min(store.profile.step, LADDER.length - 1)
      const foe = ladderAt(step)
      const people = [me(), cup ? rookie(setup) : foeOf(step)]
      const sparring = spar && !!setup
      const title = foe.champion && !sparring && !cup
      const seed = setup?.seed ?? (Math.random() * 2 ** 31) | 0
      const mods = setup?.mods ?? modsFor(store.profile.up)
      await dressFighters(people)
      if (cup) {
        show.stop()
        menuStage.versus(true)
        menuStage.flurry()
        const p = people[1]
        const stay = await this.versus.reveal([this.versus.mine(), { name: p.name, pfp: '', wins: p.wins, losses: p.losses }], null, cupText(setup))
        if (!stay || mode !== 'versus') {
          this.busy = false
          this.quitBot?.()
          return
        }
      }
      this.setMode('fight')
      this.busy = false
      const full = first || (cup && setup.fight === setup.of) || (title && step === store.profile.step)
      first = false
      let session = null
      const state = await show.run({
        people, me: 0, full, note: title ? 'TITLE FIGHT' : sparring ? 'SPARRING' : cup ? (setup.fight === setup.of ? 'ROOKIE CUP FINAL' : 'ROOKIE CUP') : '',
        session: () => (session = new LocalSession({ seed, modsA: mods, bot: botFor(step, seed, setup ? setup.level : careerLevel(step, store.profile.prestige)), revives: setup?.revives ?? 0 })),
        onStart: (f) => this.onFightStart?.(f, { bot: true }),
        onEnd: (s) => this.onFightEnd?.(s, { bot: true }),
        fallen: (f) => this.fallen?.(f, session),
      })
      if (!state) return
      const pending = setup ? this.endBot(session.log, session.state) : Promise.resolve(store.settle(state, 0, { mode: 'career', foeStep: step }))
      this.results({ state, me: 0, people, pending, again: cup ? null : () => this.botFight(sparring ? null : step), next: () => (cup ? this.multiplayer(true) : this.fightNext()) })
    },

    // pending: a promise of settleFight's answer (from the server or from here).
    async results({ state, me: side, people, pending, again, next, note, rematchLabel = 'Rematch' }) {
      this.onResults?.(state)
      const go = (fn) => () => {
        this.onLeaveResults?.()
        cards.clear()
        fn()
      }
      const buttons = [button('Lobby', '', go(() => wipe(() => this.home()))), again && button(rematchLabel, '', go(again)), button('Next fight', 'gold big', go(next))].filter(Boolean)
      this.extraResults?.(buttons, state)
      const n = cards.results({ state, me: side, people, res: null, note: note ?? (store.saved ? '' : store.remote ? 'Sign in to keep your progress.' : 'Offline: progress will not be saved.'), buttons })
      let res = null
      try {
        res = await pending
      } catch {
        n.querySelector('.note').textContent = 'The server did not answer, so this fight could not be counted.'
      }
      if (!n.isConnected || !res) return
      cards.fill(n, res)
      if (res.cup?.again) n.querySelector('.note').textContent = 'So close! The final is still yours to win: go again.'
      if (!res.levels.length && !res.belt && !res.cup?.got && !res.rank?.up) return
      await new Promise((r) => setTimeout(r, 2300))
      if (!n.isConnected) return
      if (res.belt) {
        audio.play('roar')
        await cards.levelUp('CHAMPION', { cash: 0, crates: 0 }, 'NEW BELT HOLDER')
      }
      if (res.cup?.got) {
        const { fight, of, champion, got } = res.cup
        if (champion) audio.play('roar')
        await cards.levelUp(champion ? 'CHAMPION' : `${fight} of ${of}`, { ...got, item: got.item && item(got.item).name }, 'ROOKIE CUP')
      }
      if (res.rank?.up) await cards.levelUp(DIVISIONS[divisionOf(res.rank.to)].name, {}, 'NEW DIVISION')
      for (const l of res.levels) await cards.levelUp(`Level ${l.level}`, l)
    },

    update(dt) {
      if (mode === 'lobby') lobby.update(dt)
      else if (menuStage.mode) {
        menuStage.quiet = this.covered || menu.isOpen
        menuStage.aside = menu.isOpen
        home.aside(menu.isOpen)
        menuStage.update(dt)
      }
      else show.update(dt)
      this.onUpdate?.(dt)
    },
    setQuality(p) {
      arena.setQuality(p)
      effects.quality = p.particles
      lobby.setQuality(p)
    },
    resize(w, h) {
      arena.setViewport(h * stage.renderer.getPixelRatio())
      effects.setViewport(h * stage.renderer.getPixelRatio(), stage.camera.fov)
    },
    // Development: straight into a fight, no show.
    async start(id = 'pip') {
      show.stop()
      this.setMode('fight')
      const step = LADDER.findIndex((f) => f.id === id)
      const people = [me(), foeOf(step)]
      await dressFighters(people)
      const seed = (Math.random() * 1e9) | 0
      show.run({ people, me: 0, late: true, session: () => new LocalSession({ seed, bot: botFor(step, seed) }) })
      await new Promise((r) => setTimeout(r, 0))
    },
  }
  game.versus = new Versus(ui, { back: () => wipe(() => game.home()), ...installOnline(game, ui) })
  // Tap your fighter in the main menu and they throw a combo.
  stage.renderer.domElement.addEventListener('pointerdown', () => {
    if (mode !== 'menu' || menu.isOpen) return
    audio.play('gloveLight', { gain: 0.7 })
    menuStage.flurry()
  })
  installPlatform(game, ui)
  installTutorial(game, ui)
  return game
}
