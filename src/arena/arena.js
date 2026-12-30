import { CircleGeometry, CylinderGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, Scene } from 'three'

// Phase 1 placeholder: a floor, an eight-sided edge and plain light.
export function createArena() {
  const scene = new Scene()
  scene.background = new Color('#0a0b10')
  const floor = new Mesh(new CircleGeometry(5, 8), new MeshStandardMaterial({ color: '#c9ccd4', roughness: 0.9 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const rim = new Mesh(new CylinderGeometry(5.05, 5.05, 0.3, 8, 1, true), new MeshStandardMaterial({ color: '#20232c', side: 2 }))
  rim.position.y = 0.05
  const key = new DirectionalLight('#fff4e2', 2.6)
  key.position.set(3, 9, 5)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 25 })
  scene.add(floor, rim, key, new HemisphereLight('#cdd8ff', '#33302c', 1.1))
  return { scene, update() {}, crowd() {} }
}
