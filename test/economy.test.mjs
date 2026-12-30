import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../src/shared/economy.js'
import { LADDER } from '../src/shared/ladder.js'
import { botFor, replayFight } from '../src/shared/replay.js'
import { createBot, think } from '../src/shared/bot.js'
import { createFight, pushLog, step } from '../src/shared/sim.js'

const NOW = 1_800_000_000_000
const fresh = () => E.readProfile(null, NOW)
const fightState = (over = {}, stats = {}) => ({ result: { winner: 0, method: 'KO', total: 900, ...over }, f: [{ kd: 0, s: { landed: 30, perfect: 1, counters: 2, taken: 20, best: 3, zones: [20, 5, 5], ...stats } }, { kd: 0, s: {} }] })

test('a win by knockout pays about the reference amounts', () => {
  const p = fresh()
  const r = E.settleFight(p, fightState(), 0, { now: NOW })
  assert.equal(r.lines[0].cash, 240)
  assert.equal(r.lines[1].cash, 60)
  assert.ok(r.xp >= 200 && r.xp <= 250 && r.doubleXp.left === 2, String(r.xp)) // the first fights of a day count double
  assert.equal(p.cash, 300 + r.cash + r.levels.reduce((n, l) => n + l.cash, 0))
})
test('fighting the same person again and again pays a part of everything, once', () => {
  const at = (share) => E.settleFight(fresh(), fightState(), 0, { now: NOW, share, mult: { cash: 2, xp: 2 } })
  const full = at(1)
  const half = at(0.5)
  assert.ok(Math.abs(half.cash - full.cash / 2) <= 3, `${half.cash} of ${full.cash}`)
  assert.ok(Math.abs(half.xp - full.xp / 2) <= 1)
})
test('the Rookie Cup pays every finished fight once, and its final has to be won', () => {
  const p = fresh()
  const go = (over, cup = true) => E.settleFight(p, fightState(over), 0, { now: NOW, cup }).cup
  assert.equal(go({}, false), null)
  assert.equal(go({ winner: 1, method: 'FORFEIT' }), null)
  assert.equal(go({ winner: 1 }).got.cash, 150)
  for (let i = 0; i < 3; i++) go({})
  assert.ok(p.owned.includes('gl-rookie'))
  assert.ok(go({ winner: 1 }).again)
  assert.deepEqual([p.cup, p.cupWon], [4, false])
  assert.ok(go({}).champion)
  assert.ok(p.cupWon && p.owned.includes('sh-rookie'))
  assert.equal(go({}), null)
  assert.deepEqual([E.readProfile(p, NOW).cup, E.readProfile({ fights: 9 }, NOW).cup, E.readProfile({ fights: 1 }, NOW).cup], [5, 5, 0])
})
test('the Rookie Cup can be skipped and picked up again where it was', () => {
  const p = fresh()
  const go = () => E.settleFight(p, fightState(), 0, { now: NOW, cup: true }).cup
  const skip = (off) => E.act(p, { type: 'skipCup', off }, NOW).ok
  go()
  assert.ok(skip(true) && !E.inCup(p))
  assert.equal(go(), null)
  assert.ok(E.readProfile(JSON.parse(JSON.stringify(p)), NOW).cupOff)
  assert.ok(skip(false))
  assert.equal(go().fight, 2)
  p.cup = E.CUP.length
  assert.equal(skip(true), false)
})
test('the first win against a player pays once, and cup prizes are never sold', () => {
  const p = fresh()
  const go = (a) => E.act(p, a, NOW, () => 0.5)
  p.cash = 1e6
  assert.equal(go({ type: 'claimFirstWin' }).ok, false)
  p.onlineWins = 1
  assert.equal(go({ type: 'claimFirstWin' }).got.cash, E.FIRST_WIN.cash)
  assert.equal(go({ type: 'claimFirstWin' }).ok, false)
  assert.equal(go({ type: 'buy', id: 'sh-rookie' }).ok, false)
})
test('losing still pays, quitting does not', () => {
  assert.ok(E.settleFight(fresh(), fightState({ winner: 1 }), 0, { now: NOW }).cash > 80)
  const r = E.settleFight(fresh(), fightState({ winner: 1, method: 'FORFEIT' }), 0, { now: NOW })
  assert.deepEqual([r.cash, r.xp], [0, 0])
})
test('nothing can be bought without the Cash, twice, or by unknown name', () => {
  const p = fresh()
  const go = (a) => E.act(p, a, NOW, () => 0.5)
  assert.equal(go({ type: 'buy', id: 'gl-gold' }).reason, 'cash')
  assert.equal(go({ type: 'buy', id: 'gl-neon' }).reason, 'unknown')
  p.cash = 1000
  assert.ok(go({ type: 'buy', id: 'gl-lime' }).ok)
  assert.equal(p.cash, 550)
  assert.equal(p.gear.gloves, 'gl-lime')
  assert.equal(go({ type: 'buy', id: 'gl-lime' }).reason, 'owned')
  assert.equal(go({ type: 'equip', id: 'gl-gold' }).reason, 'locked')
  for (const a of [null, {}, { type: 'toString' }, { type: 'constructor' }, { type: 'upgrade', id: '__proto__' }]) assert.equal(go(a).ok, false)
  assert.equal(p.cash, 550)
})
test('upgrades cost more each level, stop at the cap, and are worth at most 10% online', () => {
  const p = fresh()
  p.cash = 1e6
  let last = 0
  for (let i = 0; i < E.UPGRADE_MAX; i++) {
    const before = p.cash
    assert.ok(E.act(p, { type: 'upgrade', id: 'jab' }, NOW).ok)
    assert.ok(before - p.cash > last)
    last = before - p.cash
  }
  assert.equal(E.act(p, { type: 'upgrade', id: 'jab' }, NOW).reason, 'max')
  assert.ok(Math.abs(E.modsFor(p.up, true).jab - 1.1) < 1e-9)
  assert.ok(Math.abs(E.modsFor(p.up).jab - 1.3) < 1e-9)
})
test('crates follow the shown odds and pay Cash for duplicates', () => {
  assert.equal(Object.values(E.RARITIES).reduce((n, r) => n + r.odds, 0), 100)
  const p = fresh()
  p.crates = 4000
  const seen = {}
  let refunds = 0
  for (let i = 0; i < 4000; i++) {
    const r = E.act(p, { type: 'openCrate' }, NOW)
    seen[r.rarity] = (seen[r.rarity] ?? 0) + 1
    if (r.refund) refunds++
  }
  assert.ok(Math.abs(seen.common / 4000 - 0.6) < 0.05 && Math.abs(seen.rare / 4000 - 0.28) < 0.05)
  assert.ok(refunds > 3000)
  assert.equal(E.act(p, { type: 'openCrate' }, NOW).reason, 'none')
})
test('daily, spin, pass and challenge rewards are paid once', () => {
  const p = fresh()
  const go = (a, t = NOW) => E.act(p, a, t, () => 0)
  assert.ok(go({ type: 'claimDaily', day: 0 }).ok)
  assert.equal(go({ type: 'claimDaily', day: 0 }).ok, false)
  assert.equal(go({ type: 'claimDaily', day: 1 }).ok, false)
  assert.ok(go({ type: 'claimDaily', day: 1 }, NOW + 86_400_000).ok)
  assert.ok(go({ type: 'spin' }).ok)
  p.spins = 0
  assert.equal(go({ type: 'spin' }).reason, 'none')
  p.passXp = E.PASS_STEP
  assert.ok(go({ type: 'claimPass', tier: 0 }).ok)
  assert.equal(go({ type: 'claimPass', tier: 0 }).ok, false)
  assert.equal(go({ type: 'claimPass', tier: 1 }).ok, false)
  const c = E.challengesOf(p.challengeDay)[0]
  assert.equal(go({ type: 'claimChallenge', id: c.id }).ok, false)
  p.challenge[c.id] = c.goal
  assert.ok(go({ type: 'claimChallenge', id: c.id }).ok)
  assert.equal(go({ type: 'claimChallenge', id: c.id }).ok, false)
  for (let d = 0; d < 40; d++) assert.equal(E.challengesOf(d).length, 3)
})
test('the career moves only by beating the next fighter, and champions give belts', () => {
  const p = fresh()
  assert.equal(E.settleFight(p, fightState(), 0, { mode: 'career', foeStep: 3, now: NOW }).advanced, false)
  for (let i = 0; i < LADDER.length; i++) {
    const r = E.settleFight(p, fightState(), 0, { mode: 'career', foeStep: i, now: NOW })
    assert.equal(r.advanced, true)
    assert.equal(!!r.belt, LADDER[i].champion)
  }
  assert.equal(p.step, LADDER.length)
})
test('a damaged save loads clean', () => {
  const p = E.readProfile({ cash: -5, xp: 'x', owned: ['gl-gold', 'nope', 3], gear: { gloves: 'gl-ember', shorts: 'gl-gold' }, up: { jab: 99 }, step: 1e9 }, NOW)
  assert.deepEqual([p.cash, p.xp, p.up.jab, p.step], [0, 0, E.UPGRADE_MAX, LADDER.length])
  assert.equal(p.gear.gloves, 'gl-red')
  assert.ok(p.owned.includes('gl-gold') && !p.owned.includes('nope'))
  assert.deepEqual(E.readProfile(JSON.parse(JSON.stringify(p)), NOW), p)
})
test('hiding the list of keys is remembered, and only as yes or no', () => {
  const p = fresh()
  assert.equal(p.hideKeys, false)
  assert.ok(E.act(p, { type: 'hideKeys', on: true }, NOW).ok)
  assert.equal(E.readProfile(JSON.parse(JSON.stringify(p)), NOW).hideKeys, true)
  for (const on of [undefined, null, 1, 'x', {}]) assert.equal(E.act(p, { type: 'hideKeys', on }, NOW).ok, false)
  assert.equal(p.hideKeys, true)
  assert.ok(E.act(p, { type: 'hideKeys', on: false }, NOW).ok && !p.hideKeys)
})
test('nothing in the game costs anything but Cash', () => {
  assert.ok(!/gem|robux/i.test(JSON.stringify([E.ITEMS, E.PASS, E.DAILY, E.SPIN, E.VIDEO_ITEMS])))
})
test('the server can replay a bot fight from its input log, and notices a changed one', () => {
  const setup = { seed: 1234, foeStep: 4, mods: E.modsFor({ jab: 4 }) }
  const s = createFight({ seed: setup.seed, modsA: setup.mods })
  const bot = createBot(botFor(setup.foeStep, setup.seed))
  const player = createBot({ style: 'pressure', level: 0.9, seed: 3 })
  const log = []
  while (s.phase !== 'over') {
    const input = think(player, s, 0)
    pushLog(log, input)
    step(s, input, think(bot, s, 1))
  }
  assert.deepEqual(replayFight(setup, log), s)
  assert.equal(replayFight(setup, log.slice(0, 40)), null)
  for (const bad of [null, [1], [1, -3], [1, 1e9], [1, 'x']]) assert.equal(replayFight(setup, bad), null)
})
