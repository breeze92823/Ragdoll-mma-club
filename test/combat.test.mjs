import assert from 'node:assert/strict'
import test from 'node:test'
import * as M from '../src/shared/moves.js'
import * as S from '../src/shared/sim.js'
import { STYLES, createBot, think } from '../src/shared/bot.js'

const I = (press = 0, block = 0, mx = 0, mz = 0) => S.packInput(mx, mz, block, press)
// A fight past the bell with the fighters `gap` apart.
function started(gap = 1.1, opts) {
  const s = S.createFight(opts)
  while (s.phase !== 'fight') S.step(s, I(), I())
  s.f[0].x = -gap / 2
  s.f[1].x = gap / 2
  return s
}
function run(s, n, a = () => I(), b = () => I()) {
  const ev = []
  for (let i = 0; i < n; i++) ev.push(...S.step(s, a(i), b(i)))
  return ev
}
const once = (press, at = 0) => (i) => I(i === at ? press : 0)
const kinds = (ev) => ev.map((e) => e.k)

test('every strike lands in range on its own body part and misses out of range', () => {
  for (let m = 1; m <= 5; m++) {
    const s = started()
    const hit = run(s, 30, once(m)).find((e) => e.k === 'hit')
    assert.equal(hit?.zone, M.MOVES[m].zone)
    assert.ok(s.f[1].hp[hit.zone] < 100)
    assert.ok(kinds(run(started(2.6), 30, once(m))).includes('miss'))
  }
})
test('a sidestep beats a straight punch', () => {
  const s = started(1.2)
  const ev = run(s, 20, once(M.CROSS, 1), () => I(0, 0, 0, 1))
  assert.ok(!kinds(ev).includes('hit'), kinds(ev).join())
})
test('blocking the right zone stops it, the wrong zone does not', () => {
  assert.ok(kinds(run(started(), 30, once(M.CROSS, 10), () => I(0, 1))).includes('blocked'))
  assert.ok(kinds(run(started(), 30, once(M.CROSS, 10), () => I(0, 2))).includes('hit'))
  assert.ok(kinds(run(started(), 30, once(M.BODY_KICK, 10), () => I(0, 2))).includes('blocked'))
})
test('a guard raised just in time is perfect and stuns the attacker', () => {
  const s = started()
  const ev = run(s, 9, once(M.CROSS), (i) => I(0, i >= 3 ? 1 : 0))
  assert.ok(kinds(ev).includes('perfect'), kinds(ev).join())
  assert.equal(s.f[1].hp[0], 100)
  assert.equal(s.f[0].st, S.HURT)
})
test('hitting a fighter mid-strike is a counter with bonus damage', () => {
  const plain = run(started(), 20, once(M.JAB)).find((e) => e.k === 'hit')
  const s = started()
  const c = run(s, 20, once(M.JAB, 2), once(M.HEAD_KICK)).find((e) => e.k === 'hit')
  assert.equal(c.counter, 1)
  assert.ok(c.dmg > plain.dmg * 1.4)
})
test('a buffered strike comes out as soon as it can, and combos count up', () => {
  const s = started()
  const ev = run(s, 30, (i) => I(i === 0 ? M.JAB : i === 4 ? M.CROSS : 0))
  assert.deepEqual(ev.filter((e) => e.k === 'hit').map((e) => e.combo), [1, 2])
})
test('heavy blocks break the guard', () => {
  const s = started()
  const ev = run(s, 200, (i) => I(i % 32 === 10 ? M.HEAD_KICK : 0), () => I(0, 1, -1))
  assert.ok(kinds(ev).includes('guardBreak'), kinds(ev).join())
})
test('mashing drains stamina and makes strikes weaker', () => {
  const s = started(3)
  run(s, 240, () => I(M.CROSS))
  assert.ok(s.f[0].sta < 5)
  assert.ok(s.f[0].power < 0.6 && s.f[0].slow > 1.4)
})
test('head at zero is a KO, body at zero a TKO, legs at zero a knockdown', () => {
  for (const [zone, m, want] of [[0, M.JAB, 'KO'], [1, M.BODY_KICK, 'TKO']]) {
    const s = started()
    s.f[1].hp[zone] = 1
    run(s, 20, once(m))
    assert.equal(s.result?.method, want)
    assert.equal(s.result.winner, 0)
  }
  const s = started()
  s.f[1].hp[2] = 1
  run(s, 20, once(M.LEG_KICK))
  assert.equal(s.phase, 'count')
})
test('tapping gets a fighter up, and each knockdown needs more; not tapping is a KO', () => {
  const need = []
  for (const kd of [0, 2]) {
    const s = started()
    s.f[1].kd = kd
    s.f[1].hp[2] = 1
    run(s, 8, once(M.LEG_KICK))
    let n = 0
    while (s.phase === 'count' && n < 400) S.step(s, I(), I(n++ % 4 ? 0 : 1))
    assert.equal(s.phase, 'fight')
    need.push(n)
  }
  assert.ok(need[1] > need[0])
  const s = started()
  s.f[1].hp[2] = 1
  run(s, 400, once(M.LEG_KICK))
  assert.equal(s.result?.method, 'KO')
})
test('three rounds then the judges decide', () => {
  const s = started(1.1)
  let landed = false
  run(s, 3 * M.RULES.roundTicks + 1200, () => (landed ? I() : ((landed = s.f[0].s.landed > 1), I(M.JAB))))
  assert.equal(s.cards.length, 3)
  assert.equal(s.result.method === 'DEC' ? s.result.winner : 0, 0)
})
test('a defender with lag can still block inside the grace window', () => {
  const s = started()
  s.f[1].grace = 4
  const ev = run(s, 20, once(M.CROSS), (i) => I(0, i >= 7 ? 1 : 0))
  assert.ok(!kinds(ev).includes('hit'), kinds(ev).join())
})
test('same inputs, same fight; state survives JSON', () => {
  const play = (json) => {
    let s = S.createFight({ seed: 5 })
    const a = createBot({ style: 'pressure', level: 0.6, seed: 1 })
    const b = createBot({ style: 'kicker', level: 0.6, seed: 2 })
    for (let i = 0; i < 3000 && s.phase !== 'over'; i++) {
      S.step(s, think(a, s, 0), think(b, s, 1))
      if (json && i % 50 === 0) s = JSON.parse(JSON.stringify(s))
    }
    return JSON.stringify(s)
  }
  assert.equal(play(false), play(true))
})
test('bad inputs from the network are neutral', () => {
  for (const n of [NaN, -1, 1e9, 1.5, '3', null, 31, 3 << 10]) assert.equal(S.cleanInput(n), S.NO_INPUT)
})
test('better bots win, every style can win, and fights are a watchable length', () => {
  const fight = (A, B, seed) => {
    const s = S.createFight({ seed })
    const a = createBot({ ...A, seed: seed * 3 + 1 })
    const b = createBot({ ...B, seed: seed * 7 + 2 })
    let n = 0
    while (s.phase !== 'over' && n++ < 9000) S.step(s, think(a, s, 0), think(b, s, 1))
    return s
  }
  let better = 0
  let ticks = 0
  let kos = 0
  const N = 60
  const names = Object.keys(STYLES)
  const wins = {}
  for (let i = 0; i < N; i++) {
    const s = fight({ style: names[i % 4], level: 0.9 }, { style: names[(i >> 2) % 4], level: 0.2 }, i + 1)
    if (s.result.winner === 0) better++
    const e = fight({ style: names[i % 4], level: 0.5 }, { style: names[(i >> 2) % 4], level: 0.5 }, i + 99)
    ticks += e.result.total
    if (e.result.method.endsWith('KO')) kos++
    const w = e.result.winner
    if (w >= 0) wins[w ? names[(i >> 2) % 4] : names[i % 4]] = (wins[w ? names[(i >> 2) % 4] : names[i % 4]] || 0) + 1
  }
  console.log({ better: better / N, seconds: ticks / N / 30, kos: kos / N, wins })
  assert.ok(better / N > 0.75)
  assert.equal(Object.keys(wins).length, 4)
  assert.ok(ticks / N / 30 > 45 && ticks / N / 30 < 140)
})
