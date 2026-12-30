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
// Presses each strike the moment the one before has landed, against a victim who holds the right guard
// from the first hit on.
function string(list, gap, opts = {}) {
  const s = started(gap)
  const hits = []
  let n = 0
  for (let t = 0; t < 130; t++) {
    const press = n < list.length && (n === 0 || hits.length >= n) ? list[n++] : 0
    const zone = M.MOVES[list[Math.min(hits.length, list.length - 1)]].zone
    const guard = hits.length && !opts.idle ? (zone ? 2 : 1) : 0
    for (const e of S.step(s, I(press), I(0, guard))) if (['hit', 'blocked', 'perfect', 'miss'].includes(e.k)) hits.push(e.k)
  }
  return hits
}
test('basic combos connect from any normal range, even against a held guard', () => {
  const { JAB, CROSS, HEAD_KICK, BODY_KICK, LEG_KICK } = M
  for (const list of [[JAB, JAB], [JAB, CROSS], [JAB, BODY_KICK], [JAB, LEG_KICK], [CROSS, HEAD_KICK], [LEG_KICK, CROSS], [JAB, CROSS, BODY_KICK], [JAB, CROSS, HEAD_KICK]])
    for (const gap of [1.2, 1.5, 1.8, 1.9]) assert.deepEqual(string(list, gap), list.map(() => 'hit'), `${list} at ${gap}`)
})
test('nobody can be locked in place: a held guard always ends a string', () => {
  let seed = 11
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0), seed / 4294967296)
  let worst = 0
  for (let k = 0; k < 300; k++) {
    const s = started(1.3)
    let row = 0
    for (let t = 0; t < 400 && s.phase === 'fight'; t++) {
      for (const f of s.f) f.hp = [100, 100, 100]
      s.f[0].sta = 100
      s.f[1].rocked = 0
      const press = rand() < 0.4 ? 1 + Math.floor(rand() * 5) : 0
      const zone = s.f[0].st === S.ATTACK ? M.MOVES[s.f[0].move].zone : 0
      const before = s.f[1].st
      for (const e of S.step(s, I(press, rand() < 0.3 ? 1 : 0, 1), I(0, row ? (zone ? 2 : 1) : 0))) if (e.k === 'hit') row = before === S.HURT ? row + 1 : 1
      if (s.f[1].st !== S.HURT) row = 0
      worst = Math.max(worst, row)
    }
  }
  assert.ok(worst >= 3 && worst <= 5, String(worst))
})
test('a hit freezes both fighters and the clock, and presses made meanwhile count', () => {
  const s = started()
  while (!s.stop) S.step(s, I(s.f[0].st === S.ATTACK ? 0 : M.CROSS), I(0, 0, 1))
  assert.equal(s.stop, M.MOVES[M.CROSS].stop)
  const still = () => JSON.stringify([s.clock, ...s.f.map((f) => [f.x, f.z, f.t, f.st, f.kx])])
  const before = still()
  S.step(s, I(M.JAB), I(0, 0, 1))
  while (s.stop) S.step(s, I(), I(0, 0, 1))
  assert.equal(still(), before)
  assert.ok(kinds(run(s, 12)).includes('hit'))
})
test('knockback is spread over several ticks, never one jump', () => {
  for (let m = 1; m <= 5; m++) {
    const s = started(1.4)
    let most = 0
    for (let t = 0; t < 40; t++) {
      const x = s.f[1].x
      S.step(s, I(t ? 0 : m), I())
      most = Math.max(most, Math.abs(s.f[1].x - x))
    }
    assert.ok(most < 0.16, `${m}: ${most}`)
  }
})
test('holding guard is never perfect, also through a combo; a fresh press is', () => {
  for (const at of [0, 3]) {
    const s = started()
    const ev = run(s, 40, (i) => I(i === 6 ? M.JAB : i === 30 ? M.CROSS : 0), (i) => I(0, i >= at ? 1 : 0))
    assert.ok(kinds(ev).includes('blocked') && !kinds(ev).includes('perfect'), kinds(ev).join())
  }
  const s = started()
  const ev = run(s, 60, (i) => I(i === 0 ? M.JAB : i === 25 ? M.CROSS : 0), (i) => I(0, i >= 5 ? 1 : 0))
  assert.ok(!kinds(ev).includes('perfect'), 'guard pressed while stunned and held')
})
test('two quick presses are both remembered, and being hit does not delete them', () => {
  const s = started(1.3)
  const ev = run(s, 40, (i) => I(i === 0 ? M.JAB : i === 1 ? M.CROSS : i === 2 ? M.BODY_KICK : 0))
  assert.deepEqual(ev.filter((e) => e.k === 'hit').map((e) => e.m), [M.JAB, M.CROSS, M.BODY_KICK])
  const h = started(1.3)
  const got = run(h, 40, once(M.JAB), (i) => I(i === 1 ? M.HEAD_KICK : i === 2 ? M.CROSS : 0))
  assert.deepEqual(got.filter((e) => e.k === 'swing' && e.i === 1).map((e) => e.m), [M.HEAD_KICK, M.CROSS])
  // Pressed at once, before a slow first strike has even landed.
  for (const list of [[M.LEG_KICK, M.CROSS, M.HEAD_KICK], [M.LEG_KICK, M.CROSS, M.BODY_KICK], [M.BODY_KICK, M.CROSS, M.JAB]]) {
    const q = run(started(1.4), 70, (i) => I(list[i] ?? 0))
    assert.deepEqual(q.filter((e) => e.k === 'hit').map((e) => e.m), list)
  }
  // Guard pressed while stunned means: guard instead.
  const g = started(1.3)
  const none = run(g, 40, once(M.JAB), (i) => I(i === 1 ? M.HEAD_KICK : i === 2 ? M.CROSS : 0, i >= 8 ? 1 : 0))
  assert.deepEqual(none.filter((e) => e.k === 'swing' && e.i === 1).map((e) => e.m), [M.HEAD_KICK])
  assert.equal(g.f[1].st, S.BLOCK)
})
test('a landed strike goes straight into the guard; a missed jab recovers fast, a head kick does not', () => {
  const guardAfter = (m, gap) => {
    const s = started(gap)
    S.step(s, I(m), I())
    for (let t = 1; t < 60; t++) {
      S.step(s, I(0, 1), I())
      if (s.f[0].st === S.BLOCK) return t
    }
  }
  assert.ok(guardAfter(M.CROSS, 1.3) <= M.MOVES[M.CROSS].windup + M.MOVES[M.CROSS].stop + M.RULES.cancel)
  assert.ok(guardAfter(M.JAB, 3.4) <= 7)
  assert.ok(guardAfter(M.HEAD_KICK, 3.4) >= 26)
})
test('a strike steps in for someone just out of reach, not across the cage', () => {
  for (let m = 1; m <= 5; m++) {
    assert.ok(kinds(run(started(M.MOVES[m].range + 0.3), 40, once(m))).includes('hit'), String(m))
    assert.ok(kinds(run(started(M.MOVES[m].range + 0.7), 40, once(m))).includes('miss'), String(m))
  }
})
test('mashing one strike loses to a mid-level bot, timed combos beat it', () => {
  const styles = Object.keys(STYLES)
  const rate = (pick, hold = false) => {
    let wins = 0
    for (let k = 0; k < 40; k++) {
      const s = S.createFight({ seed: k + 1 })
      const bot = createBot({ style: styles[k % 4], level: 0.6, seed: k * 31 + 7 })
      for (let t = 0; t < 9000 && s.phase !== 'over'; t++) {
        const [f, o] = s.f
        const d = Math.hypot(o.x - f.x, o.z - f.z)
        const go = d > 1.4 ? 1 / d : 0
        const press = s.phase === 'count' ? (t % 5 ? 0 : 1) : d < 1.8 ? pick(f, s, t) : 0
        S.step(s, S.packInput((o.x - f.x) * go, (o.z - f.z) * go, 0, press, hold && !f.heavy), think(bot, s, 1))
      }
      if (s.result?.winner === 0) wins++
    }
    return wins / 40
  }
  for (const m of [M.CROSS, M.HEAD_KICK, M.BODY_KICK]) assert.ok(rate((f) => (f.st === S.IDLE ? m : 0), true) < 0.5, `only power strike ${m}`)
  for (let m = 1; m <= 5; m++) assert.ok(rate((f, s, t) => (t % 5 ? 0 : m)) < 0.5, `only strike ${m}`)
  const next = { [M.JAB]: M.CROSS, [M.CROSS]: M.HEAD_KICK }
  assert.ok(rate((f, s, t) => (f.rage >= 100 ? M.RAGE : t % 5 ? 0 : M.JAB)) < 0.5, 'jabs and rage')
  assert.ok(rate((f, s, t) => (t % 6 ? 0 : M.DODGE)) < 0.1, 'only dodging')
  assert.ok(rate((f) => (f.rage >= 100 ? M.RAGE : f.st === S.ATTACK ? (f.hit === 1 && !f.bufT && f.link < 3 ? next[f.move] ?? 0 : 0) : f.sta > 30 && !f.rest ? M.JAB : 0)) > 0.6)
})
const H = (press, hold, block = 0) => S.packInput(0, 0, block, press, hold ? 1 : 0)
test('holding a strike makes it a power strike; a normal tap or a slightly long one does not', () => {
  const held = (ticks, foe) => run(started(1.4), 50, (i) => H(i ? 0 : M.CROSS, i < ticks), foe).filter((e) => ['hit', 'guardBreak', 'blocked'].includes(e.k))
  assert.equal(held(2)[0].heavy, 0)
  assert.equal(held(8)[0].heavy, 0)
  assert.equal(held(16)[0].heavy, 1)
  assert.equal(held(50)[0].heavy, 1, 'goes off by itself')
  assert.ok(held(16)[0].dmg > held(2)[0].dmg * 1.4)
  assert.equal(held(16, () => I(0, 1))[0].k, 'guardBreak')
  assert.equal(held(2, () => I(0, 1))[0].k, 'blocked')
})
test('a jab beats a strike that is being held', () => {
  const s = started(1.4)
  const ev = run(s, 30, (i) => H(i ? 0 : M.CROSS, 1), once(M.JAB, 8)).filter((e) => e.k === 'hit')
  assert.deepEqual([ev[0].i, ev[0].counter, ev.length], [1, 1, 1])
})
test('dodging a strike in any direction makes the next one landed a counter', () => {
  for (const [x, z] of [[0, 0], [0, 1], [0, -1]]) {
    const s = started(1.4)
    const ev = run(s, 45, once(M.CROSS), (i) => I(i === 2 ? M.DODGE : i === 13 ? M.CROSS : 0, 0, x, z))
    assert.ok(kinds(ev).includes('slip') && !ev.some((e) => e.k === 'hit' && e.i === 0), kinds(ev).join())
    assert.equal(ev.find((e) => e.k === 'hit' && e.i === 1)?.counter, 1)
  }
})
test('dodging costs stamina, has a pause and is no way to be safe all the time', () => {
  const s = started(3.4)
  let safe = 0
  let n = 0
  run(s, 240, () => (s.f[0].st === S.DODGING && s.f[0].t <= M.RULES.dodgeSafe && safe++, n++, I(M.DODGE)))
  assert.ok(safe / n < 0.36, String(safe / n))
  assert.ok(s.f[0].sta < 40)
})
test('a late dodge still counts for a player with lag', () => {
  const s = started(1.4)
  s.f[1].grace = 4
  const ev = run(s, 20, once(M.CROSS), (i) => I(i === 7 ? M.DODGE : 0))
  assert.ok(kinds(ev).includes('slip') && !kinds(ev).includes('hit'), kinds(ev).join())
})
test('moving in or back changes the cross, and combos work with every kind', () => {
  for (const [dir, want] of [[1, M.OVERHAND], [0, M.CROSS], [-1, M.UPPERCUT]]) {
    const s = started(1.5)
    const hits = []
    let n = 0
    for (let t = 0; t < 100; t++) {
      const press = n < 3 && hits.length >= n ? [M.JAB, M.CROSS, M.HEAD_KICK][n++] : 0
      for (const e of S.step(s, I(press, 0, dir), I(0, hits.length ? 1 : 0))) if (['hit', 'blocked', 'perfect', 'miss'].includes(e.k)) hits.push(`${e.k}${e.m}`)
    }
    assert.deepEqual(hits, [`hit${M.JAB}`, `hit${want}`, `hit${M.HEAD_KICK}`])
  }
})
test('a hit into the fence is a slam, once per combo', () => {
  const s = started(1.4)
  s.f[0].x = 2.7
  s.f[1].x = 4.1
  const ev = run(s, 70, (i) => I(i === 0 ? M.JAB : i === 3 ? M.CROSS : i === 8 ? M.BODY_KICK : i === 24 ? M.JAB : 0))
  assert.equal(kinds(ev).filter((k) => k === 'cage').length, 1)
  assert.equal(s.f[0].s.walls, 1)
})
test('rage is earned by fighting only, faster when behind, and spent on one strike', () => {
  const idle = started(3)
  run(idle, 600)
  assert.equal(idle.f[0].rage, 0)
  assert.ok(!kinds(run(idle, 20, once(M.RAGE))).includes('rage'), 'an empty meter does nothing')
  const gain = (hp) => {
    const s = started(1.3)
    s.f[0].hp = [hp, hp, hp]
    run(s, 12, once(M.JAB))
    return s.f[0].rage
  }
  assert.ok(gain(100) > 0 && gain(60) > gain(100) * 1.3)
  const s = started(1.4)
  s.f[0].rage = 100
  const ev = run(s, 60, once(M.RAGE), once(M.JAB, 10))
  assert.ok(ev.some((e) => e.k === 'hit' && e.i === 0 && e.m === M.RAGE_STRIKE && e.level === 3), 'a jab does not stop it')
  assert.ok(s.f[0].rage < 40)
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
