import assert from 'node:assert/strict'
import test from 'node:test'
import { packState, unpackState } from '../src/shared/pack.js'
import { createBot, think } from '../src/shared/bot.js'
import { createFight, step } from '../src/shared/sim.js'

test('a packed fight carries on almost exactly like the original', () => {
  const s = createFight({ seed: 9 })
  const a = createBot({ level: 0.7, seed: 1 })
  const b = createBot({ style: 'kicker', level: 0.7, seed: 2 })
  for (let i = 0; i < 400; i++) step(s, think(a, s, 0), think(b, s, 1))
  const packed = packState(s)
  assert.ok(JSON.stringify(packed).length < 480, String(JSON.stringify(packed).length))
  const c = unpackState(packed, createFight())
  for (let i = 0; i < 10; i++) {
    step(s, 264, 264)
    step(c, 264, 264)
  }
  assert.ok(Math.abs(s.f[0].x - c.f[0].x) < 0.01 && s.f[1].st === c.f[1].st && Math.abs(s.f[1].hp[0] - c.f[1].hp[0]) < 0.02)
})
