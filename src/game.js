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
import './ui/ui.css'

// Moves the player between the three places: title, gym lobby and arena.
export function createGame(stage) {
  const ui = el('div')
  ui.id = 'ui'
  document.body.append(ui)
  installLayout()
  installTouch()
  const lobby = new Lobby(stage, stage.renderer)
  const menu = new Menu(ui, { fight: () => game.fightNext(), career: (step) => game.career(step), tutorial: () => game.tutorial(), practice: () => game.practice(), action: () => lobby.act(), gear: () => {} })
  const hud = new Hud(ui)
  const touchUi = createFightTouch(ui)
  const cards = new Cards(ui)
  const arena = createArena(stage.renderer)
  const cam = new FightCamera(stage.camera)
  const effects = new Effects(arena.scene)
  const fighters = [new Fighter(arena.scene, 0), new Fighter(arena.scene, 1)]
  const referee = new Referee(arena.scene)
  fighters[0].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.red)
  fighters[1].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.blue)
  referee.setCharacter(buildDefaultCharacter(), null)
  const show = new Show({ stage, arena, cam, effects, fighters, referee, hud, cards, touchUi })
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
  // While down, a tap anywhere counts.
  window.addEventListener('pointerdown', () => hud.downShown && strike(JAB), { capture: true })

  let mode = ''
  const applyMode = (m) => {
    mode = m
    document.body.dataset.mode = m
    menu.show(m === 'lobby')
  }

  // How a person looks in a match: name, picture, body, gear and bought effects.
  const fxOf = (gear) => ({ ko: item(gear.ko), walkout: item(gear.walkout)?.fx ? item(gear.walkout) : null, pose: item(gear.pose)?.pose })
  const me = () => ({ name: bloxity.displayName() === 'Offline' ? 'You' : bloxity.displayName(), pfp: bloxity.getPfp(), look: myLook(), gear: store.profile.gear, colors: gearFor(store.profile.gear, 0), fx: fxOf(store.profile.gear), profile: store.profile })
  const foeOf = (step) => {
    const f = ladderAt(step)
    return { name: f.name, nick: f.nick, bot: true, fighter: f, cast: f.id, colors: gearOf(f.id), fx: { ko: null, walkout: step % 5 === 4 ? { fx: 'fire', color: '#ff6a1f' } : { fx: 'sparks', color: '#ffc46a' }, pose: ['RAISE_R', 'TAUNT', 'FLEX', 'BOTH_UP'][step % 4] } }
  }
  const worn = ['', '']
  async function dressFighters(people) {
    await Promise.all(people.map(async (p, i) => {
      const key = p.cast ?? JSON.stringify(p.look)
      if (worn[i] === key && p.cast) return fighters[i].setGear(p.colors)
      const root = p.cast ? await buildCastMember(p.cast) : await buildAvatar(p.look)
      worn[i] = key
      fighters[i].setCharacter(root, p.colors)
      fighters[i].walkClip = p.cast ? null : await walkOf(p.look)
    }))
  }

  let first = true
  const game = {
    lobby, menu, hud, arena, cam, effects, fighters, referee, show, cards, foeOf, me, fxOf, dressFighters, frameFight,
    get mode() {
      return mode
    },
    get fight() {
      return show.fight
    },
    setMode: applyMode, // platform.js wraps this to report screens

    async load() {
      stage.setScene(arena.scene)
      const [ref, mine] = await Promise.all([buildCastMember('referee'), buildAvatar(myLook()), dressFighters([{ cast: 'rookie', colors: DEFAULT_GEAR.red }, foeOf(0)])])
      referee.setCharacter(ref, null)
      lobby.setAvatar(mine)
      this.title()
    },
    async refreshAvatar() {
      const mine = (this.avatarLoad = (this.avatarLoad ?? 0) + 1)
      const root = await buildAvatar(myLook())
      if (mine !== this.avatarLoad) return disposeCharacter(root) // a newer change won
      lobby.setAvatar(root)
      worn[0] = worn[1] = ''
    },

    title() {
      this.setMode('title')
      show.stop()
      show.active = true
      show.match = null
      for (const f of [...fighters, referee]) f.setVisible(false)
      arena.mood('title')
      arena.crowdBase(0.5)
      arena.emblem()
      cam.shot({ time: 60, ease: false, fn: (u, p, l) => {
        const a = u * 6
        p.set(Math.sin(a) * 14.5, 5.6 + Math.sin(a * 2) * 1.6, Math.cos(a) * 14.5)
        l.set(0, 2.2, 0)
        return layout.portrait ? 66 : 52
      } })
      cards.title(() => {
        audio.unlock()
        audio.play('roar', { gain: 0.5 })
        if (this.wantsTutorial()) this.tutorial(true)
        else this.toLobby()
      })
    },
    toLobby() {
      show.stop()
      this.setMode('lobby')
      lobby.enter()
      this.onLobby?.()
    },

    // The next step of the career ladder, or a random rematch once it is finished.
    fightNext() {
      if (this.quickMatch?.()) return
      this.career(store.profile.step < LADDER.length ? store.profile.step : Math.floor(Math.random() * LADDER.length))
    },
    career(step) {
      return this.botFight(step)
    },

    async botFight(step) {
      if (this.busy) return
      this.busy = true
      menu.close()
      const foe = ladderAt(step)
      const people = [me(), foeOf(step)]
      let setup
      try {
        setup = this.beginBot ? await this.beginBot(step) : null
      } catch {
        setup = null
      }
      const seed = setup?.seed ?? (Math.random() * 2 ** 31) | 0
      const mods = setup?.mods ?? modsFor(store.profile.up)
      await dressFighters(people)
      lobby.leave()
      this.setMode('fight')
      this.busy = false
      const full = first || (foe.champion && step === store.profile.step)
      first = false
      let session = null
      const state = await show.run({
        people, me: 0, full, note: foe.champion ? 'TITLE FIGHT' : '',
        session: () => (session = new LocalSession({ seed, modsA: mods, bot: botFor(step, seed), revives: setup?.revives ?? 0 })),
        onStart: (f) => this.onFightStart?.(f, { bot: true }),
        onEnd: (s) => this.onFightEnd?.(s, { bot: true }),
        fallen: (f) => this.fallen?.(f, session),
      })
      if (!state) return
      const pending = setup ? this.endBot(session.log, session.state) : Promise.resolve(store.settle(state, 0, { mode: 'career', foeStep: step }))
      this.results({ state, me: 0, people, pending, again: () => this.botFight(step), next: () => this.fightNext() })
    },

    // pending: a promise of settleFight's answer (from the server or from here).
    async results({ state, me: side, people, pending, again, next, note, rematchLabel = 'Rematch' }) {
      this.onResults?.(state)
      const go = (fn) => () => {
        this.onLeaveResults?.()
        cards.clear()
        fn()
      }
      const buttons = [button('Lobby', '', go(() => this.toLobby())), again && button(rematchLabel, '', go(again)), button('Next fight', 'gold big', go(next))].filter(Boolean)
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
      if (!res.levels.length && !res.belt) return
      await new Promise((r) => setTimeout(r, 2300))
      if (!n.isConnected) return
      if (res.belt) {
        audio.play('roar')
        await cards.levelUp('CHAMPION', { cash: 0, crates: 0 }, 'NEW BELT HOLDER')
      }
      for (const l of res.levels) await cards.levelUp(`Level ${l.level}`, l)
    },

    update(dt) {
      if (mode === 'lobby') lobby.update(dt)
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
      lobby.leave()
      this.setMode('fight')
      const step = LADDER.findIndex((f) => f.id === id)
      const people = [me(), foeOf(step)]
      await dressFighters(people)
      const seed = (Math.random() * 1e9) | 0
      show.run({ people, me: 0, late: true, session: () => new LocalSession({ seed, bot: botFor(step, seed) }) })
      await new Promise((r) => setTimeout(r, 0))
    },
  }
  installOnline(game, ui)
  installPlatform(game, ui)
  installTutorial(game, ui)
  return game
}
