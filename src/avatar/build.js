import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories } from './loader.js'
import { buildCastMember } from '../fight/cast.js'
import * as bloxity from '../bloxity.js'

// Some parts come as plain meshes without bone weights. On a skinned mesh those crash the renderer,
// and with it the whole game. They are modelled around the origin, so such a part is moved to where
// the one it replaced was, and fixed to the same bone.
const centreOf = (geometry) => {
  geometry.computeBoundingBox()
  return geometry.boundingBox.getCenter(new THREE.Vector3())
}
const stockParts = (root) => {
  const stock = new Map() // mesh -> { bone, centre }
  root.traverse((o) => o.isSkinnedMesh && stock.set(o, { bone: o.geometry.attributes.skinIndex?.getX(0) ?? 0, centre: centreOf(o.geometry) }))
  return stock
}
function fixWeights(root, stock) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh || (o.geometry.attributes.skinIndex && o.geometry.attributes.skinWeight)) return
    const was = stock.get(o)
    const n = o.geometry.attributes.position.count
    const index = new Uint16Array(n * 4)
    const weight = new Float32Array(n * 4)
    for (let i = 0; i < n * 4; i += 4) {
      index[i] = was?.bone ?? 0
      weight[i] = 1
    }
    o.geometry = o.geometry.clone() // the original may be shared
    if (was) o.geometry.translate(...was.centre.sub(centreOf(o.geometry)))
    o.geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
    o.geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  })
}

// A real player's own avatar on the shared rig, from their Bloxity look { equipped, proportions,
// skin }. Without one (guest, offline, blocked CDN) they get the painted rookie.
export async function buildAvatar(look) {
  if (look?.outfit) {
    // Bloxity dresses the rig itself: everything it sells, custom proportions included.
    const root = await loadBaseCharacter()
    const stock = stockParts(root)
    const handle = await bloxity.dress({ THREE, GLTFLoader, root, outfitKey: look.outfit, proportions: 'kit' })
    if (handle) {
      root.userData.dress = handle
      fixWeights(root, stock)
      return root
    }
  }
  if (!look?.equipped) return buildCastMember('rookie')
  const root = await loadBaseCharacter()
  const stock = stockParts(root)
  await attachEquippedAccessories(root, look.equipped, { skinTextureUrl: look.skin ?? null })
  fixWeights(root, stock)
  applyProportions(root, look.proportions ?? null)
  return root
}
export const myLook = () => (bloxity.authState.user ? { equipped: bloxity.getEquippedAvatar(), proportions: bloxity.getProportions(), skin: bloxity.getSkinTextureUrl(), outfit: bloxity.getOutfitKey() } : null)
// The same as text for the server (it only passes it on). Too long or broken = none.
export function packLook(look) {
  try {
    const { outfit: _sentApart, ...rest } = look ?? {}
    const s = rest.equipped ? JSON.stringify(rest) : ''
    return s.length <= 3000 ? s : ''
  } catch {
    return ''
  }
}
export function unpackLook(s) {
  try {
    const l = s ? JSON.parse(s) : null
    return l && typeof l.equipped === 'object' ? l : null
  } catch {
    return null
  }
}
