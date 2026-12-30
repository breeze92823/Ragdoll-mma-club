import { buildDefaultCharacter } from './avatar/character.js'
import { buildCastMember, gearOf } from './fight/cast.js'
import { Referee } from './fight/referee.js'
import { LADDER } from './shared/ladder.js'
import * as audio from './audio.js'
import { createArena } from './arena/arena.js'
import { Fighter } from './fight/fighter.js'
import { Effects } from './fight/impact.js'
import { FightCamera } from './fight/camera.js'
import { Fight } from './fight/fight.js'
import { LocalSession } from './fight/session.js'
import { DEFAULT_GEAR } from './fight/gear.js'
import { setFightControls } from './fight/controls.js'
import { Hud } from './ui/hud.js'
import { button, el } from './ui/dom.js'
import './ui/ui.css'

// Phase 1 loop: fight the bot, see the result, fight again.
export function createGame(stage) {
  const ui = el('div')
  ui.id = 'ui'
  document.body.append(ui)
  const hud = new Hud(ui)
  const arena = createArena(stage.renderer)
  const cam = new FightCamera(stage.camera)
  const effects = new Effects(arena.scene)
  const fighters = [new Fighter(arena.scene, 0), new Fighter(arena.scene, 1)]
  fighters[0].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.red)
  fighters[1].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.blue)
  const referee = new Referee(arena.scene)
  referee.setCharacter(buildDefaultCharacter(), null)
  let fight = null
  let n = 0
  stage.setScene(arena.scene)

  async function start(id = LADDER[n++ % LADDER.length].id) {
    const foe = LADDER.find((f) => f.id === id)
    fighters[1].setCharacter(await buildCastMember(id), gearOf(id))
    const bot = foe
    ui.querySelector('.again')?.remove()
    for (const f of fighters) f.reset()
    effects.clear()
    const session = new LocalSession({ seed: (Math.random() * 1e9) | 0, bot })
    fight = new Fight({ session, fighters, effects, camera: cam, hud, referee, hooks: { crowd: (v) => arena.crowd(v) } })
    hud.show(['You', foe.name], 0, [false, true])
    hud.message('ROUND 1', 'gold')
    arena.mood('fight')
    arena.screen(['YOU', 'VS', foe.name.toUpperCase()])
    setFightControls(true)
    audio.music('fight')
    audio.crowdLevel(0.5)
  }
  return {
    get fight() {
      return fight
    },
    start,
    fighters,
    referee,
    cam,
    async load() {
      fighters[0].setCharacter(await buildCastMember('rookie'), DEFAULT_GEAR.red)
      referee.setCharacter(await buildCastMember('referee'), null)
      await start()
    },
    update(dt) {
      fight?.update(dt)
      arena.update(dt, stage.camera)
      if (fight?.over && fight.heart <= 0 && !ui.querySelector('.again')) {
        setFightControls(false)
        const b = button('Next fight', 'gold big again', () => start())
        b.style.cssText = 'position:absolute;left:50%;top:45%;transform:translate(-50%,-50%)'
        ui.append(b)
      }
    },
    setQuality(p) {
      arena.setQuality(p)
      effects.quality = p.particles
    },
    resize(w, h) {
      arena.setViewport(h * stage.renderer.getPixelRatio())
      effects.setViewport(h * stage.renderer.getPixelRatio(), stage.camera.fov)
    },
  }
}
