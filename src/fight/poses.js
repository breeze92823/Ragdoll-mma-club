// Fighting poses, in degrees and CHARACTER space (see avatar/rig.js): the fighter faces +Z, its left
// is +X. +X rotation swings a limb backward and leans the torso forward; for a left arm -Y aims
// inward. Pose data only; when each one shows is decided by fighter.js from the combat state.
import { PoseBuffer } from '../avatar/rig.js'

const RAD = Math.PI / 180
const pose = (def) => {
  const p = new PoseBuffer()
  for (const [bone, v] of Object.entries(def)) if (bone !== 'y') p.set(bone, (v[0] || 0) * RAD, (v[1] || 0) * RAD, (v[2] || 0) * RAD)
  p.bobY = def.y || 0
  return p
}

const legs = { LegL1: [-22, 0, 4], LegL2: [20], LegR1: [20, 0, -6], LegR2: [24] }

export const GUARD = pose({ y: -0.05, Rig1: [0, -14], Spine1: [9, -14], Spine2: [4], Neck1: [4, 26], ArmL1: [-44, -24], ArmL2: [-98], ArmR1: [-18, 22], ArmR2: [-132], ...legs })
export const BLOCK_HEAD = pose({ y: -0.1, Rig1: [0, -8], Spine1: [16, -6], Spine2: [8], Neck1: [12, 12], ArmL1: [-78, -34], ArmL2: [-84], ArmR1: [-76, 34], ArmR2: [-86], ...legs })
export const BLOCK_BODY = pose({ y: -0.14, Rig1: [0, -10], Spine1: [26, -6], Spine2: [12], Neck1: [-14, 14], ArmL1: [-26, -40], ArmL2: [-66], ArmR1: [-22, 40], ArmR2: [-70], ...legs, LegL2: [34], LegR2: [36] })
export const HURT_HEAD = pose({ y: -0.03, Rig1: [-6, -10], Spine1: [-14, -4], Spine2: [-8], Neck1: [-18, 10], ArmL1: [14, 0, 34], ArmL2: [-44], ArmR1: [18, 0, -34], ArmR2: [-48], ...legs })
export const HURT_BODY = pose({ y: -0.12, Rig1: [6, -10], Spine1: [38, -4], Spine2: [16], Neck1: [-10, 12], ArmL1: [-8, -30, 6], ArmL2: [-58], ArmR1: [-4, 30, -6], ArmR2: [-60], ...legs, LegL2: [40], LegR2: [42] })
export const HURT_LEGS = pose({ y: -0.1, Rig1: [0, -14, 7], Spine1: [16, -10, -8], Neck1: [6, 22], ArmL1: [-40, -6, 14], ArmL2: [-70], ArmR1: [-34, 10, -14], ArmR2: [-76], LegL1: [-12, 0, 16], LegL2: [46], LegR1: [22, 0, -8], LegR2: [28] })
export const DUCK = pose({ y: -0.3, Rig1: [4, -12], Spine1: [34, -8], Spine2: [14], Neck1: [-22, 18], ArmL1: [-64, -32], ArmL2: [-92], ArmR1: [-58, 32], ArmR2: [-100], LegL1: [-58, 0, 8], LegL2: [78], LegR1: [-4, 0, -10], LegR2: [70] })
export const KNEEL = pose({ y: -0.3, Rig1: [6], Spine1: [34], Spine2: [10], Neck1: [-20], ArmL1: [-46, 0, 12], ArmL2: [-10], ArmR1: [-30, 14], ArmR2: [-70], LegL1: [-88], LegL2: [92], LegR1: [4], LegR2: [88] })
export const STAND = pose({ Spine1: [2], Neck1: [-2], ArmL1: [-4, 0, 10], ArmL2: [-16], ArmR1: [-4, 0, -10], ArmR2: [-16], LegL1: [-3, 0, 3], LegR1: [3, 0, -3] })
export const TAUNT = pose({ y: -0.02, Spine1: [-14], Spine2: [-6], Neck1: [-10], ArmL1: [-30, 0, 84], ArmL2: [-24], ArmR1: [-30, 0, -84], ArmR2: [-24], LegL1: [-6, 0, 14], LegR1: [-4, 0, -14] })
export const STARE = pose({ Spine1: [10], Spine2: [4], Neck1: [6], ArmL1: [6, 0, 14], ArmL2: [-34], ArmR1: [6, 0, -14], ArmR2: [-34], LegL1: [-10, 0, 6], LegL2: [8], LegR1: [8, 0, -6], LegR2: [6] })
export const RAISE_R = pose({ Spine1: [-6, 0, 4], Neck1: [-12, -10], ArmL1: [-8, 0, 14], ArmL2: [-30], ArmR1: [-172, 0, -8], ArmR2: [-6], LegL1: [-3, 0, 6], LegR1: [3, 0, -6] })
export const RAISE_L = pose({ Spine1: [-6, 0, -4], Neck1: [-12, 10], ArmR1: [-8, 0, -14], ArmR2: [-30], ArmL1: [-172, 0, 8], ArmL2: [-6], LegL1: [-3, 0, 6], LegR1: [3, 0, -6] })
export const BOTH_UP = pose({ y: 0.02, Spine1: [-12], Neck1: [-16], ArmL1: [-168, 0, 26], ArmL2: [-14], ArmR1: [-168, 0, -26], ArmR2: [-14], LegL1: [-4, 0, 9], LegR1: [4, 0, -9] })
export const FLEX = pose({ Spine1: [-4, 12], Neck1: [0, 22], ArmL1: [-6, 0, 92], ArmL2: [0, 0, 100], ArmR1: [-6, 0, -92], ArmR2: [0, 0, -100], LegL1: [-8, 0, 8], LegR1: [8, 0, -8] })
export const BOW = pose({ Spine1: [44], Spine2: [14], Neck1: [14], ArmL1: [-34, -30], ArmL2: [-70], ArmR1: [-34, 30], ArmR2: [-70] })
export const SAD = pose({ y: -0.03, Spine1: [26], Spine2: [12], Neck1: [28], ArmL1: [-26, 0, 4], ArmL2: [-8], ArmR1: [-26, 0, -4], ArmR2: [-8], LegL1: [-8, 0, 3], LegL2: [12], LegR1: [2, 0, -3], LegR2: [10] })
// Referee
export const REF_WATCH = pose({ y: -0.06, Spine1: [22], Neck1: [-14], ArmL1: [-30, -6, 10], ArmL2: [-40], ArmR1: [-30, 6, -10], ArmR2: [-40], LegL1: [-24, 0, 8], LegL2: [30], LegR1: [6, 0, -8], LegR2: [26] })
export const REF_PART = pose({ Spine1: [6], ArmL1: [-84, 0, 70], ArmL2: [-6], ArmR1: [-84, 0, -70], ArmR2: [-6], LegL1: [-12, 0, 8], LegR1: [10, 0, -8] })
export const REF_COUNT = pose({ y: -0.04, Spine1: [30], Neck1: [4], ArmL1: [-20, 0, 12], ArmL2: [-50], ArmR1: [-120, 0, -10], ArmR2: [-30], LegL1: [-20, 0, 8], LegL2: [24], LegR1: [10, 0, -8], LegR2: [20] })

// Strikes. `wind` and `strike` blend over the guard; the striking limb is then aimed at the target
// with IK, so it connects whatever the avatar's proportions are. near: how close the bodies may
// look at contact; reach: extra metres the body travels at full extension; lift: hop, so a short leg can reach a head.
export const STRIKES = [
  null,
  { limb: 'ArmL', near: 1.1, reach: 0.34, lift: 0, wind: pose({ y: -0.06, Rig1: [0, -8], Spine1: [10, -4], Spine2: [4], Neck1: [4, 14], ArmL1: [-34, -18, 8], ArmL2: [-112], ArmR1: [-20, 24], ArmR2: [-132], ...legs }), strike: pose({ y: -0.07, Rig1: [6, -24], Spine1: [10, -26], Spine2: [4, -8], Neck1: [2, 48], ArmL1: [-88, 44], ArmL2: [-4], ArmR1: [-14, 24], ArmR2: [-134], LegL1: [-34, 0, 4], LegL2: [22], LegR1: [30, 0, -6], LegR2: [14] }) },
  { limb: 'ArmR', near: 1.1, reach: 0.36, lift: 0, wind: pose({ y: -0.09, Rig1: [0, -26], Spine1: [10, -22], Spine2: [4, -6], Neck1: [6, 46], ArmL1: [-58, -24], ArmL2: [-96], ArmR1: [-16, 24, -22], ArmR2: [-116], ...legs, LegR2: [36] }), strike: pose({ y: -0.08, Rig1: [10, 22], Spine1: [14, 34], Spine2: [4, 12], Neck1: [2, -58], ArmL1: [-50, -30], ArmL2: [-108], ArmR1: [-90, -52], ArmR2: [-3], LegL1: [-36, 0, 4], LegL2: [30], LegR1: [40, 0, -6], LegR2: [10] }) },
  { limb: 'LegR', near: 1.4, reach: 0.6, lift: 0.3, wind: pose({ y: -0.08, Rig1: [-4, -30], Spine1: [2, -20], Neck1: [4, 44], ArmL1: [-56, -10, 14], ArmL2: [-80], ArmR1: [-30, 20, -20], ArmR2: [-80], LegL1: [-6], LegL2: [14], LegR1: [-34, 0, -20], LegR2: [100] }), strike: pose({ y: 0, Rig1: [-36, 10, -4], Spine1: [-6, 2, 4], Spine2: [4], Neck1: [34, -10], ArmL1: [-50, 10, 26], ArmL2: [-96], ArmR1: [88, 0, -16], ArmR2: [-20], LegL1: [12], LegL2: [6], LegR1: [-116, 0], LegR2: [4] }) },
  { limb: 'LegR', near: 1.4, reach: 0.5, lift: 0.1, wind: pose({ y: -0.08, Rig1: [0, -28], Spine1: [6, -16], Neck1: [4, 40], ArmL1: [-54, -16, 8], ArmL2: [-88], ArmR1: [-34, 20, -14], ArmR2: [-88], LegL1: [-8], LegL2: [16], LegR1: [-20, 0, -24], LegR2: [90] }), strike: pose({ y: -0.02, Rig1: [-26, 10, -3], Spine1: [2, 2, 4], Neck1: [22, -10], ArmL1: [-54, 4, 16], ArmL2: [-100], ArmR1: [74, 0, -14], ArmR2: [-28], LegL1: [14], LegL2: [8], LegR1: [-88, 0], LegR2: [6] }) },
  { limb: 'LegR', near: 1.35, reach: 0.4, lift: 0, wind: pose({ y: -0.1, Rig1: [2, -26], Spine1: [10, -14], Neck1: [4, 36], ArmL1: [-54, -20], ArmL2: [-92], ArmR1: [-36, 22, -8], ArmR2: [-96], LegL1: [-12], LegL2: [22], LegR1: [22, 0, -22], LegR2: [66] }), strike: pose({ y: -0.09, Rig1: [-16, 10, -2], Spine1: [8, 2, 3], Neck1: [10, -10], ArmL1: [-54, -10, 8], ArmL2: [-100], ArmR1: [54, 0, -10], ArmR2: [-40], LegL1: [2], LegL2: [22], LegR1: [-50, 0], LegR2: [10] }) },
  // Overhand: up and over. Uppercut: from the knees. Rage strike: everything there is.
  { limb: 'ArmR', near: 1.1, reach: 0.42, lift: 0.06, wind: pose({ y: -0.04, Rig1: [-6, -34], Spine1: [-4, -30], Spine2: [-2, -8], Neck1: [8, 58], ArmL1: [-62, -20], ArmL2: [-90], ArmR1: [-120, 10, -46], ArmR2: [-96], ...legs, LegR2: [40] }), strike: pose({ y: -0.12, Rig1: [16, 28], Spine1: [28, 38], Spine2: [8, 14], Neck1: [-12, -64], ArmL1: [-40, -30], ArmL2: [-112], ArmR1: [-104, -46], ArmR2: [-10], LegL1: [-44, 0, 4], LegL2: [40], LegR1: [44, 0, -6], LegR2: [10] }) },
  { limb: 'ArmR', near: 1.08, reach: 0.3, lift: 0.1, wind: pose({ y: -0.26, Rig1: [6, -28], Spine1: [30, -28], Spine2: [8, -8], Neck1: [-18, 50], ArmL1: [-66, -28], ArmL2: [-92], ArmR1: [16, 10, -14], ArmR2: [-86], LegL1: [-46, 0, 4], LegL2: [62], LegR1: [6, 0, -6], LegR2: [62] }), strike: pose({ y: 0.04, Rig1: [-8, 26], Spine1: [-12, 34], Spine2: [-6, 12], Neck1: [4, -58], ArmL1: [-48, -30], ArmL2: [-110], ArmR1: [-128, -34], ArmR2: [-34], LegL1: [-16, 0, 4], LegL2: [8], LegR1: [22, 0, -6], LegR2: [4] }) },
  { limb: 'ArmR', near: 1.1, reach: 0.6, lift: 0.22, wind: pose({ y: -0.2, Rig1: [-8, -46], Spine1: [-6, -38], Spine2: [-6, -12], Neck1: [10, 78], ArmL1: [-78, -10, 10], ArmL2: [-60], ArmR1: [30, 10, -60], ArmR2: [-70], LegL1: [-50, 0, 6], LegL2: [66], LegR1: [14, 0, -10], LegR2: [58] }), strike: pose({ y: 0.02, Rig1: [18, 34], Spine1: [24, 44], Spine2: [8, 16], Neck1: [-8, -76], ArmL1: [10, 0, 40], ArmL2: [-40], ArmR1: [-96, -56], ArmR2: [-2], LegL1: [-50, 0, 4], LegL2: [44], LegR1: [56, 0, -6], LegR2: [20] }) },
]
