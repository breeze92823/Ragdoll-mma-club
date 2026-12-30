import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { SHARED_VERSION } from '../src/shared/version.js'
import { COPY, SOURCE, hash, read } from '../scripts/sync-shared.mjs'

test('shared rules match their version stamp (run `npm run sync`)', () => {
  assert.equal(hash(read(SOURCE)), SHARED_VERSION)
})
test('the backend has the same copy', { skip: !existsSync(COPY) && 'backend folder not here' }, () => {
  assert.deepEqual(read(COPY), read(SOURCE))
})
test('shared rules avoid maths that differs between browsers', () => {
  for (const [name, code] of read(SOURCE).filter(([n]) => n === 'sim.js' || n === 'bot.js')) {
    const src = code.replace(/\/\/.*$/gm, '')
    assert.ok(!/Math\.(sin|cos|tan|atan2?|hypot|exp|pow|random|log)|\*\*|Date\b|performance/.test(src), name)
  }
})
