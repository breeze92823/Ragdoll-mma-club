import { sdk } from './bloxity.js'

// Bloxity features around rewards and screens: ads, death screen, video rewards, leaderboards,
// ribbons. Like bloxity.js, nothing here throws, and without the SDK every call has a harmless
// answer, so the game has one code path everywhere.
const safe = (fn, fallback) => {
  try {
    return fn(sdk()) ?? fallback
  } catch (err) {
    console.warn('[bloxity]', err)
    return fallback
  }
}

// Same ids as the server's BOARDS (src/bloxity.ts): the server submits, this shows the trophy button.
const BOARDS = [
  { id: 'weekly-wins', label: 'Online wins this week', order: 'desc', mode: 'sum', format: 'number', reset: 'weekly' },
  { id: 'knockouts', label: 'Total knockouts', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'win-streak', label: 'Best win streak', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'fastest-ko', label: 'Fastest knockout', order: 'asc', mode: 'best', format: 'time', reset: 'none' },
]
const side = (position, ...sizes) => ({ position, sizes })
const SCREENS = {
  menu: { slots: [side('middle-left', '300x600', '160x600'), side('middle-right', '300x600', '160x600')] },
  lobby: { slots: [side('middle-left', '160x600', '300x250')] },
  results: { slots: [side('middle-left', '160x600'), side('bottom-center', '728x90', '320x50')] },
  panel: { slots: [side('middle-left', '300x600', '160x600')] },
  gameplay: {}, // reported, never shown: no banners during a fight
}
// Where this game's own interface sits on each screen.
const KEEP_FREE = { menu: ['bottom-center'], lobby: ['top-right', 'middle-right', 'bottom-center'], results: ['bottom-right'], panel: ['top-right', 'middle-right', 'bottom-right'], gameplay: [] }

export function setup() {
  safe((s) => s?.leaderboard?.define?.(BOARDS))
  safe((s) => s?.ads?.declareScreens?.(SCREENS))
  for (const f of ['emotes', 'walks']) safe((s) => s?.game?.registerFeature?.(f))
}
let shown = ''
export function screen(type) {
  if (type === shown) return
  shown = type
  if (type) safe((s) => s?.ads?.screen?.(type, { skip: KEEP_FREE[type] }))
  else safe((s) => s?.ads?.hideScreen?.())
}
export function onAdBreak(start, end) {
  safe((s) => s?.ads?.onBreakStart?.(start))
  safe((s) => s?.ads?.onBreakEnd?.(end))
}
export const adsAvailable = () => safe((s) => s?.ads?.isAvailable?.(), false) === true

// Resolves with a reward token to hand to the server, or null when no video was watched.
async function watch(ask) {
  try {
    const r = await ask(sdk())
    if (r?.status === 'completed') return { token: r.rewardToken ?? null }
    return { token: null, why: r?.status === 'denied' && r.reason === 'cooldown' ? `Next video in ${Math.ceil((r.retryAfterMs ?? 30000) / 1000)}s` : 'No video right now, try again later.' }
  } catch {
    return { token: null, why: 'No video right now, try again later.' }
  }
}
export const watchReward = (placement) => watch((s) => s?.ads?.showRewarded?.(placement))
export const watchRevive = () => watch((s) => s?.videoRewards?.watchRevive?.())
export const watchItem = (id) => watch((s) => s?.videoRewards?.watchItem?.(id))
export async function videoConfig() {
  try {
    return (await sdk()?.videoRewards?.getConfig?.()) ?? null
  } catch {
    return null
  }
}
export async function takePopupTurn() {
  try {
    return (await sdk()?.videoRewards?.takePopupTurn?.()) === true
  } catch {
    return false
  }
}
export const popupDismissed = () => safe((s) => s?.videoRewards?.popupDismissed?.())

// The death screen. onCount(n): seconds until the player may continue (0 = now).
export function deathScreen(onCount) {
  const d = safe((s) => s?.deathScreen?.show?.(), null)
  if (!d) {
    onCount(0)
    return { respawn: () => true, hide() {} }
  }
  const off = safe(() => d.onCountdown?.(onCount), null)
  return {
    respawn: () => safe(() => d.respawn(), true) !== false,
    hide() {
      if (typeof off === 'function') off()
      safe((s) => s?.deathScreen?.hide?.())
    },
  }
}
export function onRibbon(fn) {
  safe((s) => s?.badges?.onEarned?.(fn))
}
export async function friendIds() {
  try {
    const list = await sdk()?.social?.getFriends?.()
    return new Set((Array.isArray(list) ? list : []).map((f) => f._id))
  } catch {
    return new Set()
  }
}
export async function partyMembers() {
  try {
    const p = await sdk()?.party?.getLaunch?.()
    return Array.isArray(p?.members) ? p.members : []
  } catch {
    return []
  }
}
export function gameplay(on) {
  safe((s) => (on ? s?.game?.gameplayStart?.() : s?.game?.gameplayEnd?.()))
}
// fn(event, data): play_emote, stop_emote, pointer_lock_changed...
export function onPlayerEvent(fn) {
  safe((s) => s?.player?.onEvent?.((event, data) => {
    try {
      fn(event, data)
    } catch (err) {
      console.warn('[bloxity] player event', err)
    }
  }))
}
