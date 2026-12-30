import { BoxGeometry, BufferAttribute, Color, Mesh, MeshStandardMaterial, Matrix4, Quaternion } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Gloves, wraps and shorts, worn over any avatar on the shared rig. Sizes are in rig units (the rig
// is 6.4 units tall); geometry is shared by every fighter, colours belong to each one.
const box = (w, h, d, r, x, y, z, rz = 0) => {
  const g = new RoundedBoxGeometry(w, h, d, 2, r)
  if (rz) g.rotateZ(rz)
  return g.translate(x, y, z)
}
// Each piece is one mesh with a colour slot per vertex, so a whole fighter's kit is five draw calls.
const slot = (geo, name) => {
  const g = geo.index ? geo.toNonIndexed() : geo
  g.userData.slot = name
  return g
}
function piece(parts) {
  const slots = parts.flatMap((g) => Array(g.attributes.position.count).fill(g.userData.slot))
  const geo = mergeGeometries(parts)
  geo.setAttribute('color', new BufferAttribute(new Float32Array(slots.length * 3), 3))
  geo.userData = { slots }
  return geo
}
let shared = null
const geometry = () =>
  (shared ??= {
    // Authored hanging straight down from the wrist, thumb toward the body (+X for the right hand).
    glove: piece([
      slot(box(1.46, 1.3, 1.86, 0.42, 0, -0.38, 0.04), 'gloves'), slot(box(1.36, 0.6, 1.7, 0.2, 0, 0.3, 0), 'gloves'), slot(box(0.5, 0.95, 0.62, 0.22, 0.72, -0.2, 0.5, 0.18), 'gloves'),
      slot(box(1.4, 0.34, 1.78, 0.1, 0, 0.72, 0), 'trim'), slot(box(1.3, 0.42, 1.68, 0.08, 0, 1.08, 0), 'wraps'),
    ]),
    waist: piece([slot(new BoxGeometry(2.92, 0.86, 1.72), 'shorts'), slot(new BoxGeometry(2.98, 0.26, 1.78).translate(0, 0.4, 0), 'trim')]),
    legL: piece([slot(new BoxGeometry(1.47, 1.12, 1.7), 'shorts'), slot(new BoxGeometry(0.1, 1.14, 0.5).translate(0.735, 0, 0), 'trim')]),
    legR: piece([slot(new BoxGeometry(1.47, 1.12, 1.7), 'shorts'), slot(new BoxGeometry(0.1, 1.14, 0.5).translate(-0.735, 0, 0), 'trim')]),
  })

export const DEFAULT_GEAR = {
  red: { gloves: '#d8141c', shorts: '#b30f16', trim: '#f2c14e', wraps: '#f4f4f0' },
  blue: { gloves: '#1a50e0', shorts: '#123da8', trim: '#f2c14e', wraps: '#f4f4f0' },
}

const m4 = new Matrix4()
// Hangs a mesh on a bone at a place given in character space while the rig is in its bind pose.
function hang(root, bone, mesh, x, y, z) {
  if (!bone) return
  mesh.matrixAutoUpdate = false
  mesh.matrix.copy(bone.matrixWorld).invert().multiply(root.matrixWorld).multiply(m4.makeTranslation(x, y, z))
  mesh.castShadow = true
  bone.add(mesh)
}

export class Gear {
  // root: a character in its bind pose. parent: where the gloves live (they follow the wrists in
  // world space, so stretched or scaled arms never distort them).
  constructor(root, parent, colors) {
    // Own copies of the colours only: positions are shared.
    const own = (geo) => {
      const g = geo.clone()
      g.userData = geo.userData
      return g
    }
    const g = Object.fromEntries(Object.entries(geometry()).map(([k, v]) => [k, own(v)]))
    this.geos = Object.values(g)
    this.gloveMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.05 })
    this.gloveMat.onBeforeCompile = (sh) => {
      // Neon gear glows in its own colours.
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor;')
    }
    this.shortsMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })
    const n = root.nodes
    root.updateMatrixWorld(true)
    this.worn = []
    const wear = (bone, geo, x, y, z) => {
      const m = new Mesh(geo, this.shortsMat)
      hang(root, bone, m, x, y, z)
      this.worn.push(m)
    }
    wear(n.Spine1, g.waist, 0, 2.72, 0)
    wear(n.LegL1, g.legL, 0.7, 1.9, 0)
    wear(n.LegR1, g.legR, -0.7, 1.9, 0)
    const rootQ = root.getWorldQuaternion(new Quaternion())
    this.hands = ['L', 'R'].map((side) => {
      const lower = n[`Arm${side}2`]
      const tip = n[`Arm${side}2_leaf`]
      const group = new Mesh(g.glove, this.gloveMat)
      group.castShadow = true
      parent.add(group)
      return { side, lower, tip, group, rest: lower ? lower.getWorldQuaternion(new Quaternion()).invert().multiply(rootQ) : null }
    })
    this.unit = root.scale.x
    this.setColors(colors)
  }

  setColors(colors) {
    this.colors = { ...this.colors, ...colors }
    const c = {}
    for (const k of ['gloves', 'shorts', 'trim', 'wraps']) c[k] = new Color(this.colors[k] ?? '#ffffff')
    for (const geo of this.geos) {
      const a = geo.attributes.color
      geo.userData.slots.forEach((k, i) => a.setXYZ(i, c[k].r, c[k].g, c[k].b))
      a.needsUpdate = true
    }
    this.gloveMat.emissive.set(this.colors.glow ? '#ffffff' : '#000000')
    this.gloveMat.emissiveIntensity = this.colors.glow ? 1.5 : 0
    this.shortsMat.metalness = this.colors.metal ? 0.8 : 0
    this.shortsMat.roughness = this.colors.metal ? 0.28 : 0.55
  }

  // After the pose is final. parent's inverse world matrix is not needed: `parent` is the scene.
  follow() {
    for (const h of this.hands) {
      if (!h.lower || !h.tip) continue
      h.group.position.setFromMatrixPosition(h.tip.matrixWorld)
      h.lower.getWorldQuaternion(h.group.quaternion).multiply(h.rest)
      const s = this.unit * (h.swell ?? 1)
      h.group.scale.set(h.side === 'L' ? -s : s, s, s)
    }
  }
  setVisible(on) {
    for (const h of this.hands) h.group.visible = on
    for (const m of this.worn) m.visible = on
  }

  dispose() {
    for (const m of this.worn) m.removeFromParent()
    for (const h of this.hands) h.group.removeFromParent()
    for (const g of this.geos) g.dispose()
    this.gloveMat.dispose()
    this.shortsMat.dispose()
  }
}
export const tint = (hex, k) => `#${new Color(hex).multiplyScalar(k).getHexString()}`
