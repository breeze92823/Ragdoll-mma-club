import { gearLook } from './shared/economy.js'
import { DEFAULT_GEAR } from './fight/gear.js'

// The colours a fighter wears in a corner. Free starter gear takes the corner's colour, so two new
// players never look the same; bought gear always keeps its own.
export function gearFor(gear, corner) {
  const c = gearLook(gear)
  if (corner !== 1) return c
  if (!gear?.gloves || gear.gloves === 'gl-red') c.gloves = DEFAULT_GEAR.blue.gloves
  if (!gear?.shorts || gear.shorts === 'sh-red') Object.assign(c, { shorts: DEFAULT_GEAR.blue.shorts, trim: DEFAULT_GEAR.blue.trim })
  return c
}
