import { Color, DirectionalLight, HemisphereLight, PMREMGenerator, PointLight } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GYM, LIGHT } from './config.js'

// Indoor lighting: a dim fill, a soft image-based environment so PBR materials have something to
// reflect, one shadow-casting key light whose shadow box follows the player (full shadow
// resolution over a small area), and a red and a blue light at the two ends of the hall.
export function createLighting(scene, renderer, preset) {
  scene.background = new Color(LIGHT.background)

  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = LIGHT.envIntensity
  pmrem.dispose()

  const hemi = new HemisphereLight(LIGHT.fillSky, LIGHT.fillGround, LIGHT.fillIntensity)
  const key = new DirectionalLight(LIGHT.keyColor, LIGHT.keyIntensity)
  key.castShadow = preset.shadows
  key.shadow.mapSize.set(preset.shadowMap, preset.shadowMap)
  const r = LIGHT.shadowRange
  Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 60 })
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.03
  scene.add(hemi, key, key.target)

  for (const side of [-1, 1]) {
    const corner = new PointLight(side < 0 ? GYM.red : GYM.blue, LIGHT.cornerIntensity, LIGHT.cornerDistance, 2)
    corner.position.set(side * (GYM.width / 2 - 2), GYM.trimHeight, 0)
    scene.add(corner)
  }

  return {
    setShadows(next) {
      key.castShadow = next.shadows
      if (key.shadow.mapSize.x !== next.shadowMap) {
        key.shadow.mapSize.set(next.shadowMap, next.shadowMap)
        key.shadow.map?.dispose()
        key.shadow.map = null
      }
    },
    // Called every frame with the player's position so the shadow box follows them.
    update(focus) {
      const o = LIGHT.keyOffset
      key.position.set(focus.x + o.x, focus.y + o.y, focus.z + o.z)
      key.target.position.copy(focus)
    },
  }
}
