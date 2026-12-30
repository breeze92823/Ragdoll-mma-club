import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../src/shared/economy.js'
import * as P from '../src/shared/progress.js'
import { LADDER } from '../src/shared/ladder.js'

const DAY = 86_400_000
const NOW = Date.UTC(2027, 0, 5, 12) // season 1
const fresh = (now = NOW) => E.readProfile(null, now)
const fight = (winner = 0, stats = {}, method = 'KO') => ({ result: { winner, method, total: 900 }, f: [{ kd: 0, s: { thrown: 50, landed: 25, perfect: 1, counters: 2, taken: 20, best: 3, slips: 1, heavies: 1, zones: [20, 5, 5], ...stats } }, { kd: 0, s: {} }] })
const settle = (p, winner, opts = {}, stats, method) => E.settleFight(p, fight(winner, stats, method), 0, { now: NOW, ...opts })
const labels = (r) => r.lines.map((l) => l.label)
const act = (p, type, args = {}, now = NOW) => E.act(p, { type, ...args }, now, () => 0.5)

test('two losses in a row make the next finished fight pay a purse, once; quitting earns none', () => {
  const p = fresh()
  settle(p, 1)
  assert.ok(!labels(settle(p, 1)).includes('Comeback purse'))
  assert.deepEqual(settle(p, 1, {}, {}, 'FORFEIT').lines, [])
  const r = settle(p, 0)
  assert.equal(r.lines.find((l) => l.label === 'Comeback purse').cash, E.COMEBACK)
  assert.ok(!labels(settle(p, 0)).includes('Comeback purse'))
  const q = fresh()
  for (let i = 0; i < 3; i++) settle(q, 1, {}, {}, 'FORFEIT')
  assert.ok(!labels(settle(q, 0)).includes('Comeback purse'))
})
test('underdog and bounty Cash come only with a win', () => {
  assert.deepEqual(labels(settle(fresh(), 0, { underdog: true, bounty: 250 })).slice(-2), ['Underdog win', 'Champion’s bounty'])
  assert.ok(!labels(settle(fresh(), 1, { underdog: true, bounty: 250 })).some((l) => /Underdog|bounty/.test(l)))
})
test('the first three finished fights of a day give double XP', () => {
  const p = fresh()
  settle(p, 1, {}, {}, 'FORFEIT')
  const xp = [0, 1, 2, 3].map(() => settle(p, 0).xp)
  assert.deepEqual([xp[0], xp[2]], [xp[3] * 2, xp[3] * 2])
  assert.equal(settle(p, 0, { now: NOW + DAY }).xp, xp[0])
})
test('results name what was better than this player’s usual', () => {
  const p = fresh()
  assert.equal(settle(p, 0, {}, { counters: 9 }).better, '', 'nothing to compare with yet')
  settle(p, 0)
  settle(p, 0)
  assert.match(settle(p, 0, {}, { perfect: 6 }).better, /^6 perfect blocks, you average 1\.0$/)
  assert.equal(settle(p, 0, {}, { counters: 0, perfect: 0, slips: 0, landed: 5 }).better, '')
})
test('first-week goals pay once and only in the first week', () => {
  const p = fresh()
  assert.equal(act(p, 'claimWeek', { id: 'ko' }).ok, false)
  settle(p, 0)
  assert.equal(act(p, 'claimWeek', { id: 'ko' }).got.cash, 150)
  assert.equal(act(p, 'claimWeek', { id: 'ko' }).ok, false)
  assert.equal(act(p, 'claimWeek', { id: 'perfect' }, NOW + 8 * DAY).ok, false)
  assert.equal(P.inFirstWeek(E.readProfile({ fights: 4 }, NOW), E.utcDay(NOW)), false, 'not for saves from before')
  settle(p, 1, { now: NOW + DAY })
  settle(p, 1, { now: NOW + DAY })
  settle(p, 1, { now: NOW + 2 * DAY })
  assert.equal(p.days, 3)
})
test('somebody away for a week gets a gift and a mission, somebody away for less does not', () => {
  const p = fresh()
  assert.equal(act(p, 'claimBack', { id: 'gift' }, NOW + 6 * DAY).ok, false)
  const t = NOW + 6 * DAY + 7 * DAY
  const back = E.readProfile(JSON.parse(JSON.stringify(p)), t)
  assert.equal(act(back, 'claimBack', { id: 'gift' }, t).got.crates, 2)
  assert.equal(act(back, 'claimBack', { id: 'gift' }, t).ok, false)
  assert.equal(act(back, 'claimBack', { id: 'mission' }, t).ok, false)
  for (let i = 0; i < 3; i++) settle(back, 1, { now: t })
  assert.equal(act(back, 'claimBack', { id: 'mission' }, t).got.cash, 600)
})
test('rank climbs towards the skill, and a division once reached stays for the season', () => {
  assert.ok(P.rankAfter(0, 600, 1) > P.rankAfter(0, 0, 1))
  assert.equal(P.rankAfter(305, 0, 0), 300)
  assert.equal(P.rankAfter(305, 2000, 0, true), 300, 'quitting costs, but not the division')
  let rp = 0
  for (let i = 0; i < 400; i++) rp = P.rankAfter(rp, 700, i % 2)
  assert.ok(rp > 600 && rp < 1000, String(rp))
  const p = fresh()
  p.rp = 290
  const r = settle(p, 0, { rank: { target: 700 } })
  assert.ok(r.rank.up && p.peak === 1 && p.seasonFights === 1)
  assert.equal(settle(p, 0).rank, null)
})
test('a new season pays the old one, resets the pass and halves the rank', () => {
  const p = fresh()
  Object.assign(p, { rp: 700, peak: 2, seasonFights: 9, passXp: E.PASS_STEP * 2, passClaimed: [0], cash: 0, crates: 0 })
  const t = P.seasonEnds(1) + 1
  assert.equal(P.seasonOf(t), 2)
  E.refresh(p, t)
  assert.deepEqual([p.season, p.rp, p.peak, p.seasonFights, p.passXp, p.passClaimed.length, p.crates], [2, 350, 1, 0, 0, 0, 1], 'unclaimed pass steps are not lost')
  assert.deepEqual([p.prize, p.badges], [[1, 2], [[1, 2]]])
  assert.equal(act(p, 'claimSeason', {}, t).got.cash, 1000)
  assert.equal(act(p, 'claimSeason', {}, t).ok, false)
  E.refresh(p, t)
  assert.equal(p.rp, 350, 'only once')
  assert.deepEqual(E.readProfile(JSON.parse(JSON.stringify(p)), t), p)
  const old = E.readProfile({ fights: 50, passXp: 900 }, NOW)
  assert.deepEqual([old.season, old.passXp, old.prize], [1, 900, null], 'saves from before seasons keep their pass')
})
test('every pass has the same steps, real items, and its own two prizes', () => {
  for (const pass of P.PASSES) {
    assert.equal(pass.length, E.PASS.length)
    for (const r of pass) if (r.item) assert.ok(E.item(r.item), r.item)
  }
  assert.equal(new Set(P.PASSES.map((x) => x.at(-1).item)).size, 3)
  const prizes = new Set([...P.PASSES.flat(), ...E.CUP, ...P.MASTERY.flatMap((m) => m.gives)].map((r) => r.item))
  for (const i of E.ITEMS.filter((x) => x.prize)) {
    assert.ok(prizes.has(i.id), `${i.id} can be won`)
    assert.equal(act({ ...fresh(), cash: 1e9 }, 'buy', { id: i.id }).ok, false)
  }
})
test('mastery steps pay once, and titles have to be earned', () => {
  const p = fresh()
  assert.equal(act(p, 'claimMastery', { id: 'counters', tier: 0 }).ok, false)
  assert.equal(act(p, 'setTitle', { id: 'counters' }).ok, false)
  p.life.counters = 400
  for (const tier of [0, 1, 2]) assert.ok(act(p, 'claimMastery', { id: 'counters', tier }).ok)
  assert.equal(act(p, 'claimMastery', { id: 'counters', tier: 2 }).ok, false)
  for (const tier of [3, -1, '0', null]) assert.equal(act(p, 'claimMastery', { id: 'counters', tier }).ok, false)
  assert.ok(p.owned.includes('gl-viper'))
  assert.ok(act(p, 'setTitle', { id: 'counters' }).ok)
  assert.equal(E.readProfile({ title: 'legend' }, NOW).title, '')
})
test('prestige restarts the career only when it is finished, keeps training, and makes fighters better, never perfect', () => {
  const p = fresh()
  p.up.jab = 5
  assert.equal(act(p, 'prestige').ok, false)
  for (let i = 1; i <= P.PRESTIGE.length; i++) {
    p.step = LADDER.length
    assert.ok(act(p, 'prestige').ok)
  }
  p.step = LADDER.length
  assert.equal(act(p, 'prestige').ok, false)
  assert.deepEqual([p.prestige, p.up.jab], [5, 5])
  assert.equal(P.careerLevel(0, 0), undefined)
  for (let s = 0; s < LADDER.length; s++) for (let n = 1; n <= 5; n++) assert.ok(P.careerLevel(s, n) >= (P.careerLevel(s, n - 1) ?? LADDER[s].level) && P.careerLevel(s, n) <= 1)
})
