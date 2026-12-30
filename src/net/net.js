import { Client } from '@colyseus/sdk'
import { DEV_MODE } from '../config.js'
import * as bloxity from '../bloxity.js'
import { packLook, myLook } from '../avatar/build.js'
import { SHARED_VERSION } from '../shared/version.js'
import { store } from '../store.js'

// The connection to the gym. The game never waits for it: without a server everything still works
// against bots, and this keeps trying quietly in the background.
//   net.on(type, fn)       server messages, plus 'open', 'closed', 'dropped', 'back', 'players'
//   net.request / net.send
const LOCAL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `http://${location.hostname}:2567` : '')
const handlers = new Map()
const TYPES = ['hello', 'profile', 'leaderboard', 'matched', 'snap', 'over', 'reward', 'challenge', 'declined', 'rematch', 'away', 'offerBot', 'cup', 'dethroned', 'skipped', 'wantsSkip', 'free', 'knobs', 'trouble', 'replaced']
const emit = (type, m) => {
  for (const fn of handlers.get(type) ?? []) {
    try {
      fn(m)
    } catch (err) {
      console.warn('[net] handler failed', type, err)
    }
  }
}
export const net = {
  room: null,
  matches: false, // same rules on both sides: online fights are possible
  stale: '', // the server runs other rules: 'wait' = looking for an updated one, 'reload' = this page is the old side
  relay: '',
  stopped: false,
  on(type, fn) {
    if (!handlers.has(type)) handlers.set(type, new Set())
    handlers.get(type).add(fn)
    return () => handlers.get(type).delete(fn)
  },
  get id() {
    return this.room?.sessionId ?? ''
  },
  get players() {
    return this.room?.state?.players
  },
  send(type, m) {
    if (import.meta.env.DEV && this.lag) return void setTimeout(() => this.room?.send(type, m), this.lag / 2)
    try {
      this.room?.send(type, m)
    } catch {
      // Between connections: nothing to do.
    }
  },
  // Development: adds a round-trip delay in both directions.
  lag: 0,
  async request(type, m) {
    if (!this.room) return { ok: false, reason: 'offline' }
    try {
      return await this.room.request(type, m)
    } catch {
      return { ok: false, reason: 'offline' }
    }
  },
  identity() {
    const look = myLook()
    return { token: bloxity.getToken(), username: bloxity.displayName() === 'Offline' ? '' : bloxity.displayName(), pfp: bloxity.getPfp(), outfit: bloxity.getOutfitKey(), avatar: packLook(look) }
  },
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let connecting = false
// While a release rolls out, old and new servers run side by side. Leave a server with other rules and
// ask for another one; when none fits, this page itself is out of date.
const STALE_WAITS = [4000, 8000, 15000, 25000, 30000, 30000] // ms before each new attempt
let staleTries = 0
let staleTimer = 0

async function open(roomId) {
  const options = { ...net.identity(), version: SHARED_VERSION }
  if (DEV_MODE || (LOCAL && !bloxity.canResolveServer()) || (import.meta.env.DEV && LOCAL)) {
    if (!LOCAL) throw new Error('no server address')
    const client = new Client(LOCAL)
    return { room: roomId ? await client.joinById(roomId, options) : await client.joinOrCreate('gym', options), relay: '' }
  }
  if (!bloxity.canResolveServer()) throw new Error('no matchmaker')
  if (roomId) {
    // A friend's invite or the Join button of Open Rooms: find the server holding that room.
    try {
      const at = await bloxity.locateRoom(roomId)
      if (at) return { room: await new Client(at.endpoint).joinById(at.roomId, options), relay: at.relayRoomId }
    } catch {
      // Gone or full: play in another one.
    }
  }
  // A new client per resolve: every endpoint belongs to one server.
  const { endpoint, relayRoomId } = await bloxity.resolveServerEndpoint(bloxity.authState.user?._id)
  return { room: await new Client(endpoint).joinOrCreate('gym', options), relay: relayRoomId }
}

export async function connect() {
  if (connecting || net.room || net.stopped) return
  connecting = true
  let wanted = net.stale ? '' : bloxity.launchRoomId() // the invited room runs other rules
  for (let tries = 0; !net.room && !net.stopped; tries++) {
    try {
      const { room, relay } = await open(wanted)
      attach(room, relay)
      break
    } catch (err) {
      if (tries === 0) console.info('[net] no server yet, playing offline:', err?.message ?? err)
      if (tries >= 1) wanted = '' // the invited room may be gone
      await sleep(Math.min(30000, 1500 * 1.7 ** tries) + Math.random() * 500)
    }
  }
  connecting = false
}

function attach(room, relay) {
  net.room = room
  net.relay = relay
  Object.assign(room.reconnection, { minUptime: 0, maxRetries: 12, maxDelay: 2500 })
  for (const t of TYPES) room.onMessage(t, (m) => (import.meta.env.DEV && net.lag ? setTimeout(() => emit(t, m), net.lag / 2) : emit(t, m)))
  room.onStateChange(() => emit('players', room.state))
  room.onDrop(() => emit('dropped'))
  room.onReconnect(() => emit('back'))
  room.onLeave(() => {
    if (net.room !== room) return
    clearTimeout(staleTimer)
    net.room = null
    net.matches = false
    store.remote = null
    store.set(store.profile)
    bloxity.updateRoom('')
    emit('closed')
    if (!net.stopped) setTimeout(connect, 1500)
  })
  room.onError?.((code, message) => console.warn('[net] room error', code, message))
  // What friends' invites and "Join" on the game page lead to.
  bloxity.updateRoom(relay ? `${relay}~${room.roomId}` : room.roomId)
  emit('open')
}

net.on('hello', (m) => {
  net.matches = m.version === SHARED_VERSION
  clearTimeout(staleTimer)
  if (net.matches) {
    net.stale = ''
    staleTries = 0
  } else if (staleTries < STALE_WAITS.length) {
    net.stale = 'wait'
    const room = net.room
    staleTimer = setTimeout(() => net.room === room && room?.leave(), STALE_WAITS[staleTries++]) // onLeave connects again
    console.warn('[net] the server runs other rules; looking for an updated one')
  } else {
    net.stale = 'reload'
    console.warn('[net] every server runs other rules; the page has to be reloaded')
  }
  if (m.knobs) emit('knobs', m.knobs)
})
net.on('profile', (m) => {
  store.remote = {
    saved: m.saved,
    act: (action) => net.request('act', action),
  }
  store.set(m.profile)
})
net.on('replaced', () => {
  net.stopped = true // the same account opened the game somewhere else
})
// Signing in or out while playing.
let lastToken
bloxity.subscribeAuth(() => {
  const token = bloxity.getToken()
  if (net.room && token !== lastToken) net.send('identify', net.identity())
  lastToken = token
})
export function shareLook() {
  const me = net.identity()
  net.send('setAvatar', { avatar: me.avatar, outfit: me.outfit })
}
