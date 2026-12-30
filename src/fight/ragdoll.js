import { Quaternion, Vector3 } from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import { RULES } from '../shared/moves.js'

// Full ragdolls for knockdowns and knockouts. Purely visual: each client runs its own and nothing
// here ever reaches the combat state. Ten boxes on the avatar's own joints. Every body is aligned
// so that zero rotation between two bodies is the rig's bind pose, which makes the joint limits
// readable: degrees in character axes (+X swings a limb back / leans forward).
const RAD = Math.PI / 180
// name, bone it drives, parent, joint (rig units), box centre, half size, mass, limits
// `hinge` limits one axis (elbows, knees), `ball` limits x / y / z.
const PARTS = [
  { n: 'torso', bone: 'Rig1', at: [0, 3.55, 0], half: [1.25, 1.15, 0.7], mass: 34 },
  { n: 'head', bone: 'Neck1', p: 'torso', j: [0, 4.8, 0], at: [0, 5.6, 0], half: [0.72, 0.72, 0.72], mass: 7, ball: [[-45, 45], [-50, 50], [-32, 32]] },
  { n: 'armL', bone: 'ArmL1', p: 'torso', j: [2, 4.8, 0.2], at: [2, 4.2, 0], half: [0.48, 0.6, 0.6], mass: 3.5, ball: [[-170, 50], [-50, 40], [-20, 130]] },
  { n: 'armR', bone: 'ArmR1', p: 'torso', j: [-2, 4.8, 0.2], at: [-2, 4.2, 0], half: [0.48, 0.6, 0.6], mass: 3.5, ball: [[-170, 50], [-40, 50], [-130, 20]] },
  { n: 'foreL', bone: 'ArmL2', p: 'armL', j: [2, 3.6, 0.2], at: [2, 2.75, 0], half: [0.6, 0.85, 0.75], mass: 3, hinge: [-140, 2] },
  { n: 'foreR', bone: 'ArmR2', p: 'armR', j: [-2, 3.6, 0.2], at: [-2, 2.75, 0], half: [0.6, 0.85, 0.75], mass: 3, hinge: [-140, 2] },
  { n: 'legL', bone: 'LegL1', p: 'torso', j: [0.7, 2.4, 0], at: [0.7, 1.8, 0], half: [0.58, 0.6, 0.66], mass: 9, ball: [[-110, 35], [-25, 25], [-12, 48]] },
  { n: 'legR', bone: 'LegR1', p: 'torso', j: [-0.7, 2.4, 0], at: [-0.7, 1.8, 0], half: [0.58, 0.6, 0.66], mass: 9, ball: [[-110, 35], [-25, 25], [-48, 12]] },
  { n: 'shinL', bone: 'LegL2', p: 'legL', j: [0.7, 1.2, 0], at: [0.7, 0.6, 0], half: [0.58, 0.6, 0.7], mass: 5, hinge: [-2, 130] },
  { n: 'shinR', bone: 'LegR2', p: 'legR', j: [-0.7, 1.2, 0], at: [-0.7, 0.6, 0], half: [0.58, 0.6, 0.7], mass: 5, hinge: [-2, 130] },
]
const STATIC = 0x0001
const ANG = 3 // Rapier's index of the first angular joint axis
const q = new Quaternion(), q2 = new Quaternion(), rootQ = new Quaternion(), v = new Vector3(), v2 = new Vector3()

let world = null
let users = 0
function fightWorld() {
  if (world) return world
  world = new RAPIER.World({ x: 0, y: -13, z: 0 })
  const floor = RAPIER.ColliderDesc.cuboid(12, 0.5, 12).setTranslation(0, -0.5, 0).setFriction(1).setRestitution(0.12)
  floor.setCollisionGroups((STATIC << 16) | 0xffff)
  world.createCollider(floor)
  // The fence: eight walls just outside the fighting area.
  const r = RULES.cageRadius + 0.75
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * (Math.PI / 4)
    const c = RAPIER.ColliderDesc.cuboid(2.4, 3, 0.25).setTranslation(Math.sin(a) * (r + 0.25), 3, Math.cos(a) * (r + 0.25)).setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }).setFriction(0.3).setRestitution(0.35)
    c.setCollisionGroups((STATIC << 16) | 0xffff)
    world.createCollider(c)
  }
  return world
}

export class Ragdoll {
  // launch: { nx, nz, power, zone }: the real final strike. onSlam(x, z, speed) when it hits the floor.
  constructor(fighter, launch, onSlam) {
    this.f = fighter
    this.onSlam = onSlam
    this.world = fightWorld()
    users++
    this.age = 0
    this.slammed = false
    const root = fighter.root
    const u = root.scale.x
    const ref = fighter.rig.reference // bind orientation of every bone, in character axes
    fighter.group.updateMatrixWorld(true)
    root.getWorldQuaternion(rootQ)
    this.parts = {}
    const group = 1 << (fighter.corner + 1)
    for (const d of PARTS) {
      const bone = root.nodes[d.bone]
      if (!bone) continue
      // Where the bone is now, turned back so that the bind pose is "no rotation". The torso is
      // driven by the spine's current lean.
      const src = d.n === 'torso' ? root.nodes.Spine2 : bone
      const Q = src.getWorldQuaternion(new Quaternion()).multiply(q.copy(ref[src.name]).invert())
      const pivot = v.setFromMatrixPosition((d.n === 'torso' ? root.nodes.Spine1 : bone).matrixWorld)
      const j = d.n === 'torso' ? [0, 2.4, 0] : d.j
      const off = v2.set((d.at[0] - j[0]) * u, (d.at[1] - j[1]) * u, (d.at[2] - j[2]) * u).applyQuaternion(Q)
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(pivot.x + off.x, Math.max(0.12, pivot.y + off.y), pivot.z + off.z).setRotation(Q).setLinearDamping(0.15).setAngularDamping(1.6).setCcdEnabled(d.n === 'torso' || d.n === 'head'),
      )
      const c = RAPIER.ColliderDesc.roundCuboid(d.half[0] * u * 0.86, d.half[1] * u * 0.86, d.half[2] * u * 0.86, 0.03).setMass(d.mass).setFriction(0.9).setRestitution(0.1)
      c.setCollisionGroups((group << 16) | STATIC | (0x6 & ~group))
      this.world.createCollider(c, body)
      this.parts[d.n] = { d, body, bone }
    }
    for (const d of PARTS) {
      if (!d.p || !this.parts[d.n]) continue
      const a = this.parts[d.p]
      const b = this.parts[d.n]
      const rel = (part) => ({ x: (d.j[0] - part.d.at[0]) * u, y: (d.j[1] - part.d.at[1]) * u, z: (d.j[2] - part.d.at[2]) * u })
      const data = d.hinge ? RAPIER.JointData.revolute(rel(a), rel(b), { x: 1, y: 0, z: 0 }) : RAPIER.JointData.spherical(rel(a), rel(b))
      const joint = this.world.createImpulseJoint(data, a.body, b.body, true)
      if (d.hinge) joint.setLimits(d.hinge[0] * RAD, d.hinge[1] * RAD)
      else d.ball.forEach(([lo, hi], i) => joint.rawSet.jointSetLimits(joint.handle, ANG + i, lo * RAD, hi * RAD))
    }
    this.launch(launch)
  }

  launch({ nx, nz, power, zone, lift = 1 }) {
    // Bodies fly the way the strike went; a head shot whips the head first and flips the body back.
    const go = (name, k, up) => this.parts[name]?.body.setLinvel({ x: nx * k, y: up, z: nz * k }, true)
    const p = power
    for (const n of Object.keys(this.parts)) go(n, 2.2 * p, 1.7 * p * lift)
    if (zone === 0) {
      go('head', 7 * p, 3 * p * lift)
      go('torso', 3.6 * p, 2.6 * p * lift)
    } else if (zone === 1) {
      go('torso', 4.8 * p, 1.6 * p * lift)
      go('head', 1.2 * p, 0.4)
    } else {
      go('shinL', 5.5 * p, 1.2)
      go('shinR', 5.5 * p, 1.2)
      go('legL', 4 * p, 1)
      go('legR', 4 * p, 1)
      go('torso', -0.6 * p, 0.6)
    }
    // Spin around the axis across the strike: backwards for the head, forwards for the legs.
    const s = (zone === 0 ? 4.2 : zone === 1 ? -2.6 : -4) * p
    this.parts.torso?.body.setAngvel({ x: nz * s, y: (Math.random() - 0.5) * 3 * p, z: -nx * s }, true)
  }

  // Called instead of the animation. Returns false when it no longer drives the bones.
  update(dt, f) {
    if (this.dead) return false
    if (f.freeze > 0) {
      f.freeze -= dt
      return true
    }
    this.age += dt
    const before = this.parts.torso.body.linvel().y
    // Two ragdolls share one world: only the first one steps it each frame.
    if (stepped !== frameId) {
      stepped = frameId
      const n = Math.max(1, Math.ceil(dt / (1 / 75)))
      this.world.timestep = Math.max(dt / n, 1e-4)
      for (let i = 0; i < n; i++) this.world.step()
    }
    const t = this.parts.torso.body
    const vy = t.linvel().y
    if (!this.slammed && this.age > 0.12 && before < -1 && vy - before > 0.8 && t.translation().y < 0.6) {
      this.slammed = true
      const p = t.translation()
      this.onSlam?.(p.x, p.z, -before)
    }
    this.write(f)
    return true
  }

  write(f) {
    const root = f.root
    const ref = f.rig.reference
    const u = root.scale.x
    f.group.position.set(f.x, f.y ?? 0, f.z)
    f.group.rotation.y = Math.atan2(f.fx, f.fz)
    root.position.y = 0
    root.scale.copy(f.scale)
    f.group.updateMatrixWorld(true)
    root.getWorldQuaternion(rootQ)
    const { body, bone, d } = this.parts.torso
    const T = body.translation()
    const Q = q.copy(body.rotation())
    // Rig1 is at the feet of the bind pose: from the torso centre go down by `at`.
    v.set(-d.at[0] * u, -d.at[1] * u, -d.at[2] * u).applyQuaternion(Q).add(T)
    bone.position.copy(root.worldToLocal(v))
    bone.quaternion.copy(q2.copy(rootQ).invert().multiply(Q)).multiply(ref.Rig1)
    // The spine relaxes to straight.
    for (const n of ['Spine1', 'Spine2']) root.nodes[n]?.quaternion.slerp(f.rig.rest[n], 0.25)
    root.updateMatrixWorld(true)
    for (const d2 of PARTS.slice(1)) {
      const p = this.parts[d2.n]
      if (!p) continue
      const world = q.copy(p.body.rotation()).multiply(ref[d2.bone])
      p.bone.quaternion.copy(p.bone.parent.getWorldQuaternion(q2).invert().multiply(world))
      p.bone.updateWorldMatrix(false, true)
    }
  }

  get position() {
    return this.parts.torso.body.translation()
  }
  get still() {
    const l = this.parts.torso.body.linvel()
    return this.age > 0.8 && Math.hypot(l.x, l.y, l.z) < 0.15
  }

  dispose() {
    if (this.dead) return
    this.dead = true
    for (const p of Object.values(this.parts)) this.world.removeRigidBody(p.body) // joints go with it
    if (--users === 0 && this.world === world) {
      world.free()
      world = null
    }
  }
}

let frameId = 0
let stepped = -1
export const nextRagdollFrame = () => frameId++
export const ragdollBodies = () => world?.bodies.len() ?? 0
