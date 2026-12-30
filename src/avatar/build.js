import { loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories } from './loader.js'
import { buildCastMember } from '../fight/cast.js'
import * as bloxity from '../bloxity.js'

// A real player's own avatar on the shared rig, from their Bloxity look { equipped, proportions,
// skin }. Without one (guest, offline, blocked CDN) they get the painted rookie.
export async function buildAvatar(look) {
  if (!look?.equipped) return buildCastMember('rookie')
  const root = await loadBaseCharacter()
  await attachEquippedAccessories(root, look.equipped, { skinTextureUrl: look.skin ?? null })
  applyProportions(root, look.proportions ?? null)
  return root
}
export const myLook = () => (bloxity.authState.user ? { equipped: bloxity.getEquippedAvatar(), proportions: bloxity.getProportions(), skin: bloxity.getSkinTextureUrl() } : null)
// The same as text for the server (it only passes it on). Too long or broken = none.
export function packLook(look) {
  try {
    const s = look?.equipped ? JSON.stringify(look) : ''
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
