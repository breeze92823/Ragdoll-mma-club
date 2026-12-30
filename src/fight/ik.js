import { Quaternion, Vector3 } from 'three'

// Two-bone IK on world positions: turns `upper` and `lower` so `tip` reaches for `target`, bending
// toward `pole`, blended by weight. Uses the joints' real positions, so it works with any limb
// length or body proportion. No allocation.
const a = new Vector3(), b = new Vector3(), c = new Vector3(), t = new Vector3()
const dir = new Vector3(), side = new Vector3(), want = new Vector3(), now = new Vector3()
const q = new Quaternion(), parent = new Quaternion(), world = new Quaternion()

function aim(bone, from, to, desired, weight) {
  now.subVectors(to, from).normalize()
  q.setFromUnitVectors(now, desired)
  bone.getWorldQuaternion(world).premultiply(q)
  bone.parent.getWorldQuaternion(parent).invert()
  bone.quaternion.slerp(world.premultiply(parent), weight)
  bone.updateWorldMatrix(false, true)
}

export function solveLimb(upper, lower, tip, target, pole, weight, maxStretch = 1) {
  if (!upper || !lower || !tip || weight <= 0.001) return
  a.setFromMatrixPosition(upper.matrixWorld)
  b.setFromMatrixPosition(lower.matrixWorld)
  c.setFromMatrixPosition(tip.matrixWorld)
  const l1 = a.distanceTo(b)
  const l2 = b.distanceTo(c)
  dir.subVectors(target, a)
  const d = Math.min(dir.length(), (l1 + l2) * 0.999 * maxStretch) || 1e-4
  dir.normalize()
  // Elbow or knee: law of cosines in the plane of the target and the pole.
  const cos = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))
  const sin = Math.sqrt(1 - cos * cos)
  side.copy(pole).addScaledVector(dir, -pole.dot(dir))
  if (side.lengthSq() < 1e-6) side.set(0, 1, 0)
  side.normalize()
  want.copy(dir).multiplyScalar(cos).addScaledVector(side, sin).normalize()
  aim(upper, a, b, want, weight)
  b.setFromMatrixPosition(lower.matrixWorld)
  c.setFromMatrixPosition(tip.matrixWorld)
  t.copy(a).addScaledVector(dir, d)
  want.subVectors(t, b).normalize()
  aim(lower, b, c, want, weight)
}
