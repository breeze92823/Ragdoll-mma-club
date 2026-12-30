import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Matrix4, Quaternion } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Gloves, wraps and shorts, worn over any avatar on the shared rig. Sizes are in rig units (the rig
// is 6.4 units tall); geometry is shared by every fighter, colours belong to each one.
const box = (w, h, d, r, x, y, z, rz = 0) => {
  const g = new RoundedBoxGeometry(w, h, d, 2, r)
  if (rz) g.rotateZ(rz)
  return g.translate(x, y, z)
}
let shared = null
const geometry = () =>
  (shared ??= {
    // Authored hanging straight down from the wrist, thumb toward the body (+X for the right hand).
    glove: mergeGeometries([box(1.46, 1.3, 1.86, 0.42, 0, -0.38, 0.04), box(1.36, 0.6, 1.7, 0.2, 0, 0.3, 0), box(0.5, 0.95, 0.62, 0.22, 0.72, -0.2, 0.5, 0.18)]),
    cuff: box(1.4, 0.34, 1.78, 0.1, 0, 0.72, 0),
    wrap: box(1.3, 0.42, 1.68, 0.08, 0, 1.08, 0),
    waist: new BoxGeometry(2.92, 0.86, 1.72),
    band: new BoxGeometry(2.98, 0.26, 1.78),
    leg: new BoxGeometry(1.47, 1.12, 1.7),
    stripe: new BoxGeometry(0.1, 1.14, 0.5),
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
    const g = geometry()
    this.mats = {
      gloves: new MeshStandardMaterial({ roughness: 0.32, metalness: 0.05 }),
      shorts: new MeshStandardMaterial({ roughness: 0.55 }),
      trim: new MeshStandardMaterial({ roughness: 0.35, metalness: 0.35 }),
      wraps: new MeshStandardMaterial({ roughness: 0.9 }),
    }
    const n = root.nodes
    root.updateMatrixWorld(true)
    const { gloves, shorts, trim, wraps } = this.mats
    this.worn = []
    const wear = (bone, geo, mat, x, y, z) => {
      const m = new Mesh(geo, mat)
      hang(root, bone, m, x, y, z)
      this.worn.push(m)
    }
    wear(n.Spine1, g.waist, shorts, 0, 2.72, 0)
    wear(n.Spine1, g.band, trim, 0, 3.12, 0)
    for (const [side, x] of [['L', 0.7], ['R', -0.7]]) {
      wear(n[`Leg${side}1`], g.leg, shorts, x, 1.9, 0)
      wear(n[`Leg${side}1`], g.stripe, trim, x * 2.05, 1.9, 0)
    }
    const rootQ = root.getWorldQuaternion(new Quaternion())
    this.hands = ['L', 'R'].map((side) => {
      const lower = n[`Arm${side}2`]
      const tip = n[`Arm${side}2_leaf`]
      const group = new Group()
      for (const [geo, mat] of [[g.glove, gloves], [g.cuff, trim], [g.wrap, wraps]]) {
        const m = new Mesh(geo, mat)
        m.castShadow = true
        group.add(m)
      }
      if (side === 'L') group.scale.x = -1
      parent.add(group)
      return { side, lower, tip, group, rest: lower ? lower.getWorldQuaternion(new Quaternion()).invert().multiply(rootQ) : null }
    })
    this.unit = root.scale.x
    this.setColors(colors)
  }

  setColors(colors) {
    for (const [k, m] of Object.entries(this.mats)) if (colors?.[k]) m.color.set(colors[k])
    const glow = colors?.glow
    this.mats.gloves.emissive.set(glow ? colors.gloves : '#000000')
    this.mats.gloves.emissiveIntensity = glow ? 1.6 : 0
    const metal = colors?.metal ? 0.85 : 0
    this.mats.shorts.metalness = metal
    this.mats.shorts.roughness = metal ? 0.28 : 0.55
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
    for (const m of Object.values(this.mats)) m.dispose()
  }
}
export const tint = (hex, k) => `#${new Color(hex).multiplyScalar(k).getHexString()}`
