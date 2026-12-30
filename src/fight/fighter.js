import { Group, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from 'three'
import { BONE_NAMES, PoseBuffer, PlayerRig } from '../avatar/rig.js'
import { disposeCharacter } from '../avatar/character.js'
import { makeAnimator } from '../avatar/animator.js'
import { ATTACK, BLOCK, DODGING, DOWN, HURT, OUT, RISING } from '../shared/sim.js'
import { BODY, HEAD, JAB, HEAD_KICK, LEGS, MOVES, RULES } from '../shared/moves.js'
import { EmotePlayer, applyClip } from '../avatar/clips.js'
import { Gear } from './gear.js'
import { solveLimb } from './ik.js'
import { Ragdoll } from './ragdoll.js'
import * as P from './poses.js'

// One fighter on screen. It never decides anything: it is given the combat state each frame
// (`setView`) and events (`react`), and turns them into movement. Order each frame:
//   pose from the state -> smoothing -> springs (hit reactions) -> bones -> IK on the striking limb
//   -> gloves. A ragdoll or an emote can take over the bones entirely.
const TAU = Math.PI * 2
const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v)
const ease = (t) => t * t * (3 - 2 * t)
const easeIn = (t) => t * t

const SPRINGS = ['headX', 'headY', 'headZ', 'bodyX', 'bodyY', 'bodyZ', 'legZ', 'drop', 'squash', 'armLX', 'armLZ', 'armRX', 'armRZ']
const LOOSE = new Set(['armLX', 'armLZ', 'armRX', 'armRZ'])
const BRUISES = [
  // zone, bone, place in rig units from the bone, size
  [HEAD, 'Neck1', [0.42, 0.95, 0.78], 0.2], [HEAD, 'Neck1', [-0.42, 0.95, 0.78], 0.2], [HEAD, 'Neck1', [0.5, 0.5, 0.79], 0.24],
  [HEAD, 'Neck1', [-0.5, 0.5, 0.79], 0.24], [HEAD, 'Neck1', [0.05, 1.3, 0.79], 0.17], [BODY, 'Spine2', [0.6, 0.0, 0.79], 0.3],
  [BODY, 'Spine2', [-0.6, -0.35, 0.79], 0.34], [BODY, 'Spine2', [0.1, -0.7, 0.79], 0.3], [LEGS, 'LegL1', [0.7, 1.0, 0.82], 0.3], [LEGS, 'LegR1', [-0.7, 0.9, 0.82], 0.28],
]
const bruiseGeo = new SphereGeometry(1, 10, 6)
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), pole = new Vector3()

const tmpQ = new Quaternion()
const S1 = (limb) => `${limb ?? 'ArmR'}1`
const root = (f, limb) => f.root.nodes[`${limb}1`]

export class Fighter {
  constructor(scene, corner) {
    this.scene = scene
    this.corner = corner // 0 red (left), 1 blue (right)
    this.group = new Group()
    scene.add(this.group)
    this.x = 0
    this.z = 0
    this.fx = corner ? -1 : 1
    this.fz = 0
    this.view = null
    this.script = null // { pose, k }: a fixed pose from the match show
    this.walkSpeed = 0 // > 0: walking by the avatar's own cycle (walkout)
    this.override = null // { update(dt) -> bool }: ragdoll or emote driving the bones
    this.target = new PoseBuffer()
    this.smooth = new PoseBuffer()
    this.out = new PoseBuffer()
    this.springs = Object.fromEntries(SPRINGS.map((k) => [k, { v: 0, x: 0 }]))
    this.freeze = 0
    this.shake = 0
    this.limp = 0 // 1 right after a heavy hit: the arms and the head hang loose
    this.stumble = 0 // seconds of catching their balance
    this.power = 0 // 0..1, how far a power strike is wound up
    this.time = Math.random() * 10
    this.stride = 0
    this.strikeW = 0
    this.lift = 0
    this.lunge = 0
    this.hurtPose = P.HURT_HEAD
    this.aimPoint = new Vector3()
    this.emote = new EmotePlayer()
    this.walkClip = null // the player's own bought walk
    this.walkT = 0
    this.bruiseLevels = [0, 0, 0]
    this.rate = 1
  }

  // root: a dressed character in its bind pose (avatar/character.js).
  setCharacter(root, colors) {
    const old = this.root
    this.gear?.dispose()
    for (const b of this.bruises ?? []) b.mesh.material.dispose()
    this.group.clear()
    if (old !== root) disposeCharacter(old)
    this.root = root
    root.rotation.set(0, 0, 0)
    root.position.set(0, 0, 0)
    this.scale = root.scale.clone()
    this.group.position.set(0, 0, 0)
    this.group.rotation.set(0, 0, 0)
    this.group.add(root)
    this.group.updateMatrixWorld(true)
    this.animator = makeAnimator(root) // binds in the bind pose, like PlayerRig below
    this.rig = new PlayerRig(root)
    this.gear = colors ? new Gear(root, this.scene, colors) : null
    this.bruises = BRUISES.map(([zone, bone, at, size]) => {
      const mat = new MeshBasicMaterial({ color: zone === HEAD ? '#7a2a55' : '#a03838', transparent: true, opacity: 0, depthWrite: false })
      const m = new Mesh(bruiseGeo, mat)
      const b = root.nodes[bone]
      if (b) {
        // `at` is in character axes: bring it into the bone's own frame.
        const p = v1.setFromMatrixPosition(b.matrixWorld)
        v2.set(at[0], bone.startsWith('Leg') ? -at[1] : at[1], at[2]).multiplyScalar(root.scale.x).add(p)
        m.position.copy(b.worldToLocal(v2))
        b.add(m)
      }
      m.visible = false
      return { zone, size, mesh: m, level: 0 }
    })
    this.smooth.copyFrom(P.STAND)
    this.gear?.setVisible(this.group.visible) // dressed while off screen
    this.refreshLimbs()
  }
  // Remembers the avatar's own limb lengths (again after a proportions change).
  refreshLimbs() {
    this.limbScale = Object.fromEntries(['ArmL', 'ArmR', 'LegL', 'LegR'].map((l) => [l, this.root.nodes[`${l}1`]?.scale.y ?? 1]))
    this.stretched = null
  }

  setGear(colors) {
    this.gear?.setColors(colors)
  }
  setVisible(on) {
    this.group.visible = on
    this.gear?.setVisible(on)
    if (on) this.gear?.follow()
  }
  bone(name) {
    return this.root?.nodes[name]
  }
  point(zone, out) {
    const n = this.root.nodes
    if (zone === HEAD) {
      out.setFromMatrixPosition((n.Neck1_leaf ?? n.Neck1).matrixWorld)
      return n.Neck1_leaf ? out.lerp(v2.setFromMatrixPosition(n.Neck1.matrixWorld), 0.45) : out
    }
    if (zone === BODY) return out.setFromMatrixPosition(n.Spine2.matrixWorld).lerp(v2.setFromMatrixPosition(n.Spine1.matrixWorld), 0.3)
    return out.setFromMatrixPosition((n.LegL2 ?? n.LegL1).matrixWorld)
  }
  fist(limb, out) {
    const n = this.root.nodes
    return out.setFromMatrixPosition((n[`${limb}2_leaf`] ?? n[`${limb}1`]).matrixWorld)
  }

  // Where the body really is, for the camera: a ragdoll can lie far from the fighter's place.
  get cx() {
    return this.override instanceof Ragdoll && !this.override.dead ? this.override.position.x : this.x
  }
  get cz() {
    return this.override instanceof Ragdoll && !this.override.dead ? this.override.position.z : this.z
  }

  setView(v) {
    this.view = v
  }

  kick(name, v) {
    this.springs[name].v += v
  }

  // A strike reached this fighter: everything here is feel only.
  react(e, blocked) {
    const s = clamp(e.power, 0.15, 1.6)
    const side = e.m === JAB ? 1 : -1 // jabs come from their left, the rest from the right
    if (blocked) {
      this.kick('bodyX', -3 * s)
      this.kick('drop', -0.7 * s)
      this.kick('headX', -2 * s)
      return
    }
    this.shake = 0.018 + 0.03 * s
    // Light hits snap the head. Heavy ones shake the arms loose and cost them their footing, and
    // the end of a combo sends them reeling.
    const level = e.level ?? 1
    if (level > 1) {
      const k = level === 3 ? 1.5 : 1
      this.limp = Math.min(1, 0.62 * k)
      this.stumble = 0.42 * k
      const fling = e.zone === BODY ? -1 : 1 // forward around a body shot, back from a head shot
      this.kick('armLX', fling * (9 + Math.random() * 5) * k)
      this.kick('armRX', fling * (9 + Math.random() * 5) * k)
      this.kick('armLZ', (6 + 6 * Math.random()) * k)
      this.kick('armRZ', -(6 + 6 * Math.random()) * k)
      this.kick('bodyY', side * 7 * k)
    }
    this.kick('squash', 2.2 * s)
    this.jolt = true
    if (e.zone === HEAD) {
      this.hurtPose = P.HURT_HEAD
      this.kick('headX', -(9 + 9 * s))
      this.kick('headY', side * 11 * s)
      this.kick('headZ', side * (e.m === HEAD_KICK ? 16 : 5) * s)
      this.kick('bodyX', -5 * s)
      this.kick('bodyZ', side * (e.m === HEAD_KICK ? 7 : 2) * s)
    } else if (e.zone === BODY) {
      this.hurtPose = P.HURT_BODY
      this.kick('bodyX', 9 * s)
      this.kick('bodyZ', -side * 8 * s)
      this.kick('headX', 7 * s)
      this.kick('drop', -1.6 * s)
    } else {
      this.hurtPose = P.HURT_LEGS
      this.kick('legZ', side * 9 * s)
      this.kick('drop', -2 * s)
      this.kick('bodyZ', side * 5 * s)
    }
  }

  // The instant of contact: show the strike fully extended, so the freeze frame reads as a hit.
  connect(m, foe) {
    const S = P.STRIKES[m]
    if (!this.root || !foe.root) return
    this.smooth.copyFrom(S.strike)
    this.limb = S.limb
    this.strikeW = 1
    this.lift = S.lift
    this.lunge = clamp(Math.hypot(foe.x - this.x, foe.z - this.z) - S.near, 0, S.reach)
    foe.point(MOVES[m].zone, this.aimPoint)
  }

  // Swelling builds up where the hits land. Cartoon marks, no blood.
  bruise(zone, hp) {
    const level = clamp((88 - hp) / 88)
    this.bruiseLevels[zone] = level
    const mine = this.bruises.filter((b) => b.zone === zone)
    mine.forEach((b, i) => (b.level = clamp(level * mine.length * 0.85 - i)))
  }
  healBruises() {
    for (const b of this.bruises ?? []) b.level = 0
  }

  // Knocked down or out: the bones belong to a ragdoll until `stand` or `reset`.
  fall(e, power) {
    if (!this.root) return
    this.override?.dispose?.()
    const strength = power * (0.75 + Math.min(1, (e.dmg ?? 6) / 14) * 0.55) * (this.launchPower ?? 1)
    this.override = new Ragdoll(this, { nx: e.nx ?? -this.fx, nz: e.nz ?? -this.fz, power: strength, zone: e.zone ?? HEAD }, this.onSlam)
  }
  // Back to animation: remember where every bone is and blend out of it.
  stand() {
    if (!(this.override instanceof Ragdoll)) return
    const n = this.root.nodes
    this.wake = { t: 0, bones: BONE_NAMES.filter((b) => n[b]).map((b) => ({ bone: n[b], q: n[b].quaternion.clone(), p: b === 'Rig1' ? n[b].position.clone() : null })) }
    this.override.dispose()
    this.override = null
    this.smooth.copyFrom(P.KNEEL)
  }
  reset(heal = true) {
    this.override?.dispose?.()
    this.override = null
    this.wake = null
    this.view = null
    this.emote.stop()
    this.script = null
    this.walkSpeed = 0
    this.limp = this.stumble = this.power = 0
    this.freeze = this.shake = this.strikeW = this.lift = this.lunge = 0
    for (const s of Object.values(this.springs)) s.x = s.v = 0
    const rig = this.root?.nodes.Rig1
    rig?.position.set(0, 0, 0)
    if (heal) this.healBruises()
  }

  place(x, z, fx, fz) {
    this.x = x
    this.z = z
    this.fx = fx
    this.fz = fz
    this.lunge = 0
  }

  update(dt, foe) {
    if (!this.root || !this.group.visible) return
    this.time += dt
    for (const b of this.bruises) {
      const o = b.mesh.material.opacity
      if (Math.abs(o - b.level * 0.62) < 0.004) continue
      b.mesh.material.opacity = o + (b.level * 0.62 - o) * Math.min(1, dt * 6)
      b.mesh.visible = b.mesh.material.opacity > 0.02
      const s = b.size * (0.55 + 0.6 * b.level)
      b.mesh.scale.set(s, s, s * (b.zone === HEAD ? 0.55 : 0.12))
    }

    if (this.override) {
      if (this.override.update(dt, this)) {
        this.group.updateMatrixWorld(true)
        this.gear?.follow()
        return
      }
      this.override = null
    }

    const frozen = this.freeze > 0
    if (frozen) this.freeze -= dt
    const v = this.view
    if (this.jolt) {
      // The freeze shows the fighter already giving way.
      this.jolt = false
      this.smooth.lerpBetween(this.smooth, this.hurtPose, 0.55)
      this.integrate(0.035)
    }
    if (frozen && v) {
      // Only the pose is held. The place always follows the rules, so nobody jumps afterwards.
      this.x = v.x
      this.z = v.z
    }
    if (!frozen) {
      if (v) this.fromState(v, dt, foe)
      else this.fromScript(dt)
      this.integrate(dt)
    }
    this.apply(dt, frozen, foe)
  }

  fromScript(dt) {
    this.strikeW = 0
    if (this.walkSpeed > 0.05) return
    const p = this.script?.pose ?? P.STAND
    this.target.copyFrom(p)
    this.breathe(0.5)
    this.ease(dt, this.script?.k ?? 9)
  }

  // Combat state -> pose.
  fromState(v, dt, foe) {
    this.x = v.x
    this.z = v.z
    this.fx = v.fx
    this.fz = v.fz
    const T = this.target
    let k = 26
    let strike = 0
    let lift = 0
    let lunge = 0
    const waiting = v.st === ATTACK && v.charge > 0 && !v.heavy
    this.power += ((waiting ? clamp(v.charge / RULES.chargeMin) : v.st === ATTACK && v.heavy ? 1 : 0) - this.power) * Math.min(1, dt * 22)
    if (v.st === ATTACK) {
      const m = MOVES[v.move]
      const S = P.STRIKES[v.move]
      const W = Math.ceil(m.windup * v.slow)
      const R = Math.ceil((v.hit === 2 ? m.whiff : m.recovery) * v.slow)
      const t = v.t
      let wind = 0
      if (waiting) wind = 1.12
      else if (v.heavy && t < W) {
        strike = easeIn(clamp((t - W + RULES.heavyDelay) / RULES.heavyDelay))
        wind = 1.12 * (1 - strike)
      } else if (t < W) {
        const u = clamp(t / W)
        wind = u < 0.5 ? ease(u / 0.5) : 1 - easeIn((u - 0.5) / 0.5)
        strike = u < 0.45 ? 0 : easeIn((u - 0.45) / 0.55)
      } else if (t < W + m.active) strike = 1
      else strike = 1 - ease(clamp((t - W - m.active) / (R * 0.85)))
      T.lerpBetween(P.GUARD, S.wind, wind)
      T.lerpBetween(T, S.strike, strike)
      k = 60
      lift = S.lift * strike
      if (foe?.root) {
        const gap = Math.hypot(foe.x - this.x, foe.z - this.z)
        lunge = clamp(gap - S.near, 0, S.reach) * strike
        if (t < W + 1) foe.point(m.zone, this.aimPoint)
      }
      this.limb = S.limb
    } else if (v.st === BLOCK) {
      T.copyFrom(v.zone === 2 ? P.BLOCK_BODY : P.BLOCK_HEAD)
      k = 38
    } else if (v.st === DODGING) {
      // Low and leaning the way they go.
      const u = clamp(v.t / v.dur)
      T.lerpBetween(P.DUCK, P.GUARD, ease(clamp((u - 0.55) / 0.45)))
      const lean = 0.34 * (1 - u)
      const sp = Math.hypot(v.vx, v.vz) || 1
      T.add('Rig1', ((v.vx * v.fx + v.vz * v.fz) / sp) * lean, 0, -((v.vz * v.fx - v.vx * v.fz) / sp) * lean * 1.3)
      k = 46
    } else if (v.st === HURT) {
      const u = clamp(v.t / Math.max(6, v.dur))
      T.lerpBetween(this.hurtPose, P.GUARD, ease(clamp((u - 0.45) / 0.55)))
      k = 30
    } else if (v.st === RISING || v.st === DOWN) {
      T.lerpBetween(P.KNEEL, P.GUARD, v.st === RISING ? ease(clamp(v.t / 22)) : 0)
      k = 12
    } else if (v.st === OUT) {
      T.copyFrom(P.KNEEL)
      k = 8
    } else T.copyFrom(P.GUARD)

    if (v.st !== ATTACK && v.st !== DOWN && v.st !== OUT) {
      this.bounce(v, dt)
      this.breathe(v.sta < 35 ? 2.2 : 1)
    }
    if (v.rocked > 0) {
      // Rubber legs.
      const a = clamp(v.rocked / 25) * 0.16
      T.add('Spine1', Math.sin(this.time * 6.2) * a, 0, Math.sin(this.time * 4.4) * a * 1.4)
      T.add('Neck1', 0.12, Math.sin(this.time * 5) * a * 1.5, Math.sin(this.time * 4.4 + 1) * a * 2)
      T.add('LegL2', Math.abs(Math.sin(this.time * 5)) * a * 2)
      T.add('ArmL1', a * 2)
      T.add('ArmR1', a * 2)
      T.bobY -= a * 0.25
    }
    if (this.stumble > 0 && v.st !== DOWN && v.st !== OUT) {
      // Quick, untidy steps to stay up.
      this.stumble -= dt
      const a = clamp(this.stumble / 0.3)
      const w = Math.sin(this.time * 21)
      T.add('LegL1', w * 0.42 * a, 0, 0.12 * a)
      T.add('LegR1', -w * 0.42 * a, 0, -0.12 * a)
      T.add('LegL2', Math.max(0, w) * 0.6 * a)
      T.add('LegR2', Math.max(0, -w) * 0.6 * a)
      T.add('Spine1', -0.1 * a, 0, Math.sin(this.time * 13) * 0.12 * a)
      T.bobY -= 0.05 * a
    }
    if (waiting) {
      // Shaking with effort.
      T.add('Spine1', Math.sin(this.time * 70) * 0.02 * this.power)
      T.add(S1(this.limb), Math.sin(this.time * 83) * 0.05 * this.power)
      T.bobY -= 0.05 * this.power
    }
    this.strikeW = strike
    this.lift += (lift - this.lift) * Math.min(1, dt * 40)
    this.lunge += (lunge - this.lunge) * Math.min(1, dt * 40)
    this.ease(dt, k)
  }

  // Light steps that follow the real footwork, and a boxer's bounce when still.
  bounce(v, dt) {
    const T = this.target
    const forward = v.vx * this.fx + v.vz * this.fz
    const side = v.vz * this.fx - v.vx * this.fz
    const speed = Math.hypot(v.vx, v.vz)
    const w = clamp(speed / 1.6)
    const before = this.stride
    this.stride += dt * (4.6 + speed * 3.2)
    if (w > 0.4 && Math.floor(before / Math.PI) !== Math.floor(this.stride / Math.PI)) this.onStep?.()
    const a = Math.sin(this.stride) * w
    const dirF = speed > 0.1 ? forward / speed : 0
    const dirS = speed > 0.1 ? side / speed : 0
    T.add('LegL1', a * 0.36 * dirF, 0, a * 0.24 * dirS)
    T.add('LegR1', -a * 0.36 * dirF, 0, -a * 0.24 * dirS)
    T.add('LegL2', Math.max(0, Math.cos(this.stride)) * 0.5 * w)
    T.add('LegR2', Math.max(0, -Math.cos(this.stride)) * 0.5 * w)
    T.add('Spine1', 0.05 * dirF * w, 0, -0.06 * dirS * w)
    const hop = Math.sin(this.time * 7.4) * (1 - w * 0.6)
    T.bobY += 0.014 * hop
    T.add('ArmL1', 0.035 * hop)
    T.add('ArmR1', -0.03 * hop)
    T.add('LegL2', -0.05 * hop)
    T.add('LegR2', -0.05 * hop)
  }
  breathe(k) {
    const b = Math.sin(this.time * TAU * (0.32 + 0.14 * k)) * 0.028 * k
    this.target.add('Spine1', b)
    this.target.add('Neck1', -b * 0.7)
  }
  ease(dt, k) {
    this.smooth.lerpBetween(this.smooth, this.target, 1 - Math.exp(-k * dt))
  }

  integrate(dt) {
    // Under-damped springs, in small steps so they stay stable at low frame rates.
    const n = Math.max(1, Math.ceil(dt / 0.008))
    const h = dt / n
    for (const key of SPRINGS) {
      const s = this.springs[key]
      if (Math.abs(s.x) < 1e-4 && Math.abs(s.v) < 1e-3) continue
      const loose = LOOSE.has(key)
      const K = loose ? 70 : key === 'drop' || key === 'squash' ? 260 : 190
      const C = loose ? 5.5 : key === 'drop' ? 17 : key === 'squash' ? 11 : 13
      for (let i = 0; i < n; i++) {
        s.v += (-K * s.x - C * s.v) * h
        s.x += s.v * h
      }
      s.x = clamp(s.x, -1.1, 1.1)
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 0.12)
    if (this.limp > 0) this.limp = Math.max(0, this.limp - dt * 1.9)
  }

  apply(dt, frozen, foe) {
    const g = this.group
    const s = this.springs
    const yaw = Math.atan2(this.fx, this.fz)
    const jx = frozen ? (Math.random() - 0.5) * 2 * this.shake : 0
    const jz = frozen ? (Math.random() - 0.5) * 2 * this.shake : 0
    g.position.set(this.x + this.fx * this.lunge + jx, (this.y ?? 0) + this.lift, this.z + this.fz * this.lunge + jz)
    g.rotation.y = yaw
    if (!this.view && this.walkSpeed > 0.05) {
      this.animator.update(dt, { grounded: true, speed: this.walkSpeed, verticalVelocity: 0, turn: 0 })
      this.smooth.copyFrom(this.animator.output)
      if (this.walkClip) applyClip(this.root, this.walkClip, (this.walkT += (dt * this.walkSpeed) / 4.6), 1)
    } else {
      const o = this.out
      o.copyFrom(this.smooth)
      const flip = 1
      o.add('Neck1', s.headX.x, s.headY.x * flip, s.headZ.x)
      o.add('Spine1', s.bodyX.x * 0.6, s.bodyY.x, s.bodyZ.x * 0.6)
      o.add('Spine2', s.bodyX.x * 0.4, 0, s.bodyZ.x * 0.5)
      o.add('LegL1', 0, 0, s.legZ.x)
      o.add('LegL2', Math.abs(s.legZ.x) * 0.8)
      if (this.limp > 0 && this.strikeW < 0.1) {
        // Loose limbs: the pose lets go of the arms and they swing after the body.
        const l = this.limp
        o.lerpArms(P.STAND, l * 0.85)
        o.add('Neck1', s.headX.x * l * 0.5, 0, s.headZ.x * l * 0.5)
      }
      o.add('ArmL1', s.armLX.x, 0, Math.max(-0.2, s.armLZ.x))
      o.add('ArmR1', s.armRX.x, 0, Math.min(0.2, s.armRZ.x))
      o.add('ArmL2', -Math.abs(s.armLX.x) * 0.7)
      o.add('ArmR2', -Math.abs(s.armRX.x) * 0.7)
      this.rig.applyPose(o)
      // Soft body: a hit flattens the fighter for a moment and it wobbles back.
      const q = s.squash.x * 0.5
      this.root.scale.set(this.scale.x * (1 + q * 0.6), this.scale.y * (1 - q), this.scale.z * (1 + q * 0.6))
      this.root.rotation.set(0, 0, 0)
      this.root.position.y = o.bobY + s.drop.x * 0.35
      this.emote.update(dt, this.root)
    }
    if (this.stretched) {
      root(this, this.stretched).scale.y = this.limbScale[this.stretched]
      this.stretched = null
    }
    if (this.wake) {
      const w = this.wake
      w.t += dt
      const u = ease(clamp(w.t / 0.75))
      for (const b of w.bones) {
        b.bone.quaternion.copy(tmpQ.copy(b.q).slerp(b.bone.quaternion, u))
        if (b.p) b.bone.position.copy(b.p).multiplyScalar(1 - u)
      }
      if (u >= 1) this.wake = null
    }
    g.updateMatrixWorld(true)
    if (this.strikeW > 0.02 && foe?.root) this.reach()
    // A power punch swells the glove until it is let go.
    if (this.gear) for (const h of this.gear.hands) h.swell = 1 + (this.limb === `Arm${h.side}` ? 0.42 * this.power : 0)
    this.gear?.follow()
  }

  reach() {
    const n = this.root.nodes
    const L = this.limb
    if (L.startsWith('Arm')) pole.set(0, -1, 0)
    else pole.set(this.fx, 0.6, this.fz)
    // Stop at the surface, not in the middle of the target.
    v1.setFromMatrixPosition(n[`${L}1`].matrixWorld)
    v2.subVectors(this.aimPoint, v1)
    const d = v2.length()
    v2.multiplyScalar(Math.max(0.1, d - 0.34) / (d || 1)).add(v1)
    // A cartoon stretch covers the last few centimetres, for short and long limbs alike.
    const upper = n[`${L}1`]
    const tip = n[`${L}2_leaf`]
    if (tip) {
      const len = v3.setFromMatrixPosition(n[`${L}2`].matrixWorld).distanceTo(v1) * 2
      const k = clamp((d - 0.34) / len, 1, 1.55)
      if (k > 1.01) {
        upper.scale.y = this.limbScale[L] * (1 + (k - 1) * this.strikeW)
        upper.updateWorldMatrix(false, true)
        this.stretched = L
      }
    }
    solveLimb(n[`${L}1`], n[`${L}2`], n[`${L}2_leaf`], v2, pole, this.strikeW)
  }

  dispose() {
    this.override?.dispose?.()
    this.gear?.dispose()
    this.group.removeFromParent()
    for (const b of this.bruises ?? []) b.mesh.material.dispose()
  }
}
