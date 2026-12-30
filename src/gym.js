import { BoxGeometry, Color, Group, MeshStandardMaterial, PlaneGeometry } from 'three'
import { GYM } from './config.js'
import { bake } from './bake.js'
import { neon, put, solidBox } from './propkit.js'
import { paintPlanks, toTexture } from './textures.js'

// The gym hall: a plain walled room to stand in until the real lobby and arena are built.
// Everything static is baked to one mesh per material; the colliders are simple boxes.
export function buildGym(scene) {
  const { width, depth, wallHeight, wallThickness: t, floorTile } = GYM
  const root = new Group()

  const planks = paintPlanks()
  const floorMat = new MeshStandardMaterial({
    map: toTexture(planks.color, { srgb: true }),
    normalMap: toTexture(planks.normal),
    color: new Color(GYM.floorTint),
    roughness: 0.75,
  })
  for (const tex of [floorMat.map, floorMat.normalMap]) tex.repeat.set(width / floorTile, depth / floorTile)
  put(root, new PlaneGeometry(width, depth), floorMat).rotation.x = -Math.PI / 2

  const wallMat = new MeshStandardMaterial({ color: GYM.wall, roughness: 0.9 })
  const red = neon(GYM.red, GYM.trimGlow)
  const blue = neon(GYM.blue, GYM.trimGlow)
  const hw = width / 2
  const hd = depth / 2
  const sides = [
    { x: 0, z: -hd - t / 2, sx: width + t * 2, sz: t },
    { x: 0, z: hd + t / 2, sx: width + t * 2, sz: t },
    { x: -hw - t / 2, z: 0, sx: t, sz: depth, trim: red },
    { x: hw + t / 2, z: 0, sx: t, sz: depth, trim: blue },
  ]
  for (const s of sides) {
    put(root, new BoxGeometry(s.sx, wallHeight, s.sz), wallMat, s.x, wallHeight / 2, s.z)
    solidBox(s.sx / 2, wallHeight / 2, s.sz / 2, s.x, wallHeight / 2, s.z)
    // The red and blue corners, as a light strip along each end wall.
    if (s.trim) put(root, new BoxGeometry(0.08, 0.16, depth - 2), s.trim, s.x - Math.sign(s.x) * (t / 2 + 0.04), GYM.trimHeight, 0, false)
  }
  solidBox(hw + t, 0.5, hd + t, 0, -0.5, 0) // floor

  const hall = bake(root)
  hall.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true
  })
  scene.add(hall)
}
