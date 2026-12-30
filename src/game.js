import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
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
  const arena = createArena()
  const cam = new FightCamera(stage.camera)
  const effects = new Effects(arena.scene)
  const fighters = [new Fighter(arena.scene, 0), new Fighter(arena.scene, 1)]
  fighters[0].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.red)
  fighters[1].setCharacter(buildDefaultCharacter(), DEFAULT_GEAR.blue)
  let fight = null
  stage.setScene(arena.scene)

  function start(bot = { style: 'pressure', level: 0.35 }) {
    ui.querySelector('.again')?.remove()
    for (const f of fighters) {
      f.override = null
      f.healBruises()
    }
    effects.clear()
    const session = new LocalSession({ seed: (Math.random() * 1e9) | 0, bot })
    fight = new Fight({ session, fighters, effects, camera: cam, hud })
    hud.show(['You', 'Rival'], 0, [false, true])
    hud.message('ROUND 1', 'gold')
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
    cam,
    async load() {
      for (const f of fighters) f.setCharacter(await loadBaseCharacter(), DEFAULT_GEAR[f.corner ? 'blue' : 'red'])
      start()
    },
    update(dt) {
      fight?.update(dt)
      if (fight?.over && fight.heart <= 0 && !ui.querySelector('.again')) {
        setFightControls(false)
        const b = button('Next fight', 'gold big again', () => start())
        b.style.cssText = 'position:absolute;left:50%;top:45%;transform:translate(-50%,-50%)'
        ui.append(b)
      }
    },
    resize(w, h) {
      effects.setViewport(h * stage.renderer.getPixelRatio(), stage.camera.fov)
    },
  }
}
