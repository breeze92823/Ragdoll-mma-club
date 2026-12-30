// Development only (never in a build): steps the game by hand and tiles the frames into one image,
// so motion can be judged from a single screenshot.
import * as sim from './shared/sim.js'
import { think } from './shared/bot.js'
import { audit } from './uiAudit.js'

const { packInput } = sim

export function installDev(hooks) {
  const { game, renderer, postfx } = hooks
  const api = {
    ...hooks,
    packInput,
    // Replaces the bot with a puppet: api.a / api.b are the next inputs of the two fighters.
    puppet(gap = 1.2) {
      const s = game.fight.session
      s.tick = function (_input, ev) {
        this.remember(this.state)
        ev.push(...sim.step(this.state, api.a ?? packInput(0, 0), api.b ?? packInput(0, 0)))
        api.a = sim.withoutPress(api.a ?? packInput(0, 0))
        api.b = sim.withoutPress(api.b ?? packInput(0, 0))
      }
      while (s.state.phase !== 'fight') sim.step(s.state, packInput(0, 0), packInput(0, 0))
      s.state.f[0].x = -gap / 2
      s.state.f[1].x = gap / 2
      s.remember(s.state)
      api.step(0.5)
      return s.state
    },
    think,
    audit,
    sim,
    // The opponent stands still; the player keeps the real controls.
    stillFoe() {
      game.fight.session.tick = function (input, ev) {
        this.remember(this.state)
        ev.push(...sim.step(this.state, input, sim.NO_INPUT))
      }
    },
    stop: () => renderer.setAnimationLoop(null),
    go: () => renderer.setAnimationLoop(hooks.loop),
    step(seconds, dt = 1 / 60) {
      for (let t = 0; t < seconds; t += dt) game.update(dt)
      postfx.render()
    },
    // frames: how many, every: seconds between them, crop: [x, y, w, h] fractions of the view
    sheet({ frames = 12, every = 1 / 30, cols = 4, crop = [0.2, 0.15, 0.6, 0.7], before } = {}) {
      api.stop()
      document.querySelector('#sheet')?.remove()
      const src = renderer.domElement
      const [cx, cy, cw, ch] = crop
      const w = Math.floor(innerWidth / cols)
      const h = Math.floor((w * ch * src.height) / (cw * src.width))
      const c = Object.assign(document.createElement('canvas'), { id: 'sheet', width: w * cols, height: h * Math.ceil(frames / cols) })
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:999'
      const g = c.getContext('2d')
      for (let i = 0; i < frames; i++) {
        before?.(i)
        api.step(every - 1e-6)
        g.drawImage(src, cx * src.width, cy * src.height, cw * src.width, ch * src.height, (i % cols) * w, Math.floor(i / cols) * h, w, h)
        g.fillStyle = '#ff0'
        g.fillText(String(i), (i % cols) * w + 4, Math.floor(i / cols) * h + 12)
      }
      document.body.append(c)
    },
    // Like `sheet`, for scenes that wait on promises: steps in small slices with pauses between.
    async film({ frames = 24, every = 1, cols = 6, until } = {}) {
      api.stop()
      document.querySelector('#sheet')?.remove()
      const src = renderer.domElement
      const w = Math.floor(innerWidth / cols)
      const h = Math.floor((w * innerHeight) / innerWidth)
      const c = Object.assign(document.createElement('canvas'), { id: 'sheet', width: w * cols, height: h * Math.ceil(frames / cols) })
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:999'
      const g = c.getContext('2d')
      for (let i = 0; i < frames; i++) {
        for (let t = 0; t < every; t += 1 / 30) {
          game.update(1 / 30)
          if (Math.round(t * 30) % 8 === 0) await new Promise((r) => setTimeout(r, 1))
        }
        postfx.render()
        g.drawImage(src, (i % cols) * w, Math.floor(i / cols) * h, w, h)
        if (until?.()) break
      }
      document.body.append(c)
    },
    // One row per strike: just before, at and after contact.
    strikes(list = [1, 2, 3, 4, 5], gap = 1.5) {
      api.stop()
      document.querySelector('#sheet')?.remove()
      const c = Object.assign(document.createElement('canvas'), { id: 'sheet', width: innerWidth, height: innerHeight })
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:9999'
      const g = c.getContext('2d')
      const w = innerWidth / 5
      const h = innerHeight / list.length
      const src = renderer.domElement
      list.forEach((m, r) => {
        game.start()
        api.puppet(gap)
        api.a = packInput(0, 0, 0, m)
        const M = [0, 3, 5, 10, 7, 6][m] / 30
        for (const [k, t] of [M * 0.6, M * 0.4 + 0.02, 0.06, 0.06, 0.06].entries()) {
          api.step(t)
          g.drawImage(src, src.width * 0.12, src.height * 0.05, src.width * 0.76, src.height * 0.8, k * w, r * h, w, h)
        }
      })
      document.body.append(c)
    },
    // Draw calls and triangles of one full frame, and how long the GPU needs for it.
    async perf(n = 40) {
      const info = renderer.info
      const gl = renderer.getContext()
      const px = new Uint8Array(4)
      info.autoReset = false
      info.reset()
      const t0 = performance.now()
      for (let i = 0; i < n; i++) {
        game.update(1 / 60)
        postfx.render()
      }
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      const ms = (performance.now() - t0) / n
      const out = { ms: +ms.toFixed(1), calls: Math.round(info.render.calls / n), tris: Math.round(info.render.triangles / n), geometries: info.memory.geometries, textures: info.memory.textures }
      info.autoReset = true
      return out
    },
    view(p, l, fov = 50) {
      game.cam.shot({ time: 99, from: { p, l, fov } })
      api.step(0.05)
    },
    clear: () => (document.querySelector('#sheet')?.remove(), api.go()),
  }
  window.__game = api
}
