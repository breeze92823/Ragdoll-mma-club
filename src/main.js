import { ACESFilmicToneMapping, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CAMERA, graphicsPreset, RENDER } from './config.js'
import * as bloxity from './bloxity.js'
import * as audio from './audio.js'
import { install as installInput } from './input.js'
import { watchTouch } from './touch.js'
import { installFightControls } from './fight/controls.js'
import { setCameraSensitivity } from './camera.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { initPhysics } from './physics.js'
import { createGovernor } from './governor.js'
import { createGame } from './game.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> game (scenes, UI) -> loop.
// The SDK is optional at every step.
let renderer = null
let postfx = null
let fpsBox = null
let game = null

const governor = createGovernor((q) => {
  renderer.shadowMap.enabled = q.shadows
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.dpr))
  postfx?.configure(q)
  setNeonBloom(q.bloom)
  game?.setQuality?.(q)
  resize()
})

function applySetting(key, value) {
  if (key === 'show_fps' && !value) {
    fpsBox?.remove()
    fpsBox = null
  } else if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'master_volume') audio.setVolume('master', value / 100)
  else if (key === 'music_volume') audio.setVolume('music', value / 100)
  else if (key === 'graphics_quality' && renderer) {
    governor.setPreset(graphicsPreset(value))
  }
}
if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) (await import('./mockSdk.js')).installMockSdk(new URLSearchParams(location.search).get('mock') || 'Tester')
bloxity.onSetting(applySetting)
bloxity.init()
audio.installAudio()

const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu
installFightControls(renderer.domElement)
watchTouch()

const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, new Scene(), camera)
postfx.configure(preset)
const stage = { renderer, camera, postfx, preset: () => graphicsPreset(bloxity.settings.graphics_quality), setScene: (s) => postfx.setScene(s) }

function resize() {
  const w = window.innerWidth
  const h = window.innerHeight
  renderer.setSize(w, h)
  postfx.setSize(w, h)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  game?.resize(w, h)
}
window.addEventListener('resize', resize)
resize()

bloxity.loadingStep('Setting up the ring')
await initPhysics()
game = createGame(stage)
for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])
bloxity.loadingStep('Taping gloves')
await Promise.race([game.load(), new Promise((r) => setTimeout(r, 6000))])

let last = performance.now()
let halfDt = 0
let frames = 0
// The portal's "Show FPS" setting.
let fpsAt = 0
let fpsN = 0
function showFps(now) {
  fpsBox ??= Object.assign(document.body.appendChild(document.createElement('div')), { className: 'fps' })
  fpsN++
  if (now - fpsAt < 500) return
  fpsBox.textContent = `${Math.round((fpsN * 1000) / (now - fpsAt))} FPS`
  fpsAt = now
  fpsN = 0
}
const loop = (now) => {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.1)) // the first frame can be older than `last`
  last = now
  governor.frame(dt)
  // Behind an open window every second frame is enough.
  if (game.covered && (halfDt = halfDt ? 0 : dt)) return
  game.update(game.covered ? dt * 2 : dt)
  postfx.render()
  if (++frames === 2) bloxity.notifyFirstFrame()
  if (bloxity.settings.show_fps) showFps(now)
}
renderer.setAnimationLoop(loop)
window.addEventListener('beforeunload', bloxity.teardown)

if (import.meta.env.DEV) import('./dev.js').then((m) => m.installDev({ game, stage, renderer, camera, postfx, audio, bloxity, governor, loop }))
