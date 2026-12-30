// Development only: a stand-in for the embedded Bloxity SDK (open the game with ?mock=<name>).
// Pairs with the backend's test/mockBloxity.mjs. Everything the game reports is kept in `calls`,
// and `fire` plays the portal's part.
export function installMockSdk(name) {
  const calls = []
  const on = {}
  const sub = (k) => (fn) => {
    ;(on[k] ??= new Set()).add(fn)
    return () => on[k].delete(fn)
  }
  const note = (k) => (...a) => void calls.push([k, ...a])
  const user = { _id: `id-${name}`, username: name, displayName: name, pfp: '' }
  let ads = 0
  const video = (placement) => {
    fire('breakStart', { kind: 'rewarded' })
    return new Promise((r) => setTimeout(() => {
      fire('breakEnd', { kind: 'rewarded', result: 'completed' })
      r({ status: 'completed', rewardToken: `${name}|${placement}|${Date.now()}${ads++}` })
    }, 400))
  }
  const fire = (k, ...a) => on[k]?.forEach((fn) => fn(...a))
  const SDK = {
    init: note('init'),
    environment: () => ({ env: 'mock', apiUrl: 'http://localhost:4999', playUrl: '', staticUrl: 'http://localhost:4999' }),
    auth: { getUser: () => user, getToken: () => `mock-token-${name}`, getGuest: () => null, onUserChanged: (fn) => (setTimeout(fn, 50, user), sub('user')(fn)) },
    settings: { listen: (k, fn) => sub(`set:${k}`)(fn), triggerAll() {} },
    game: { loadingStep: note('loadingStep'), loadingEnd: note('loadingEnd'), gameplayStart: note('gameplayStart'), gameplayEnd: note('gameplayEnd'), updateRoom: note('updateRoom'), registerFeature: note('registerFeature'), playerJoined: note('playerJoined'), playerInRoom: note('playerInRoom'), setRoomPlayers: note('setRoomPlayers') },
    portal: { showMenu: note('showMenu'), requestFullscreen: note('fullscreen'), exitFullscreen() {} },
    player: { onEvent: sub('player') },
    avatar: { getEquipped: () => null, getProportions: () => null, getSkinTextureUrl: () => '', getOutfitKey: () => '', getWalkById: async () => null, onAvatarChanged: sub('avatar'), onProportionsChanged: sub('proportions') },
    character: { canDress: () => false },
    chat: { onMessage: sub('chat'), bubbleText: (m) => m.text.slice(0, 80), attachBubble: note('bubble') },
    social: { getFriends: async () => [] },
    party: { getLaunch: async () => null },
    ui: { onReservedAreasChange: (fn) => (fn([{ id: 'toolbar', left: 0, top: 0, width: Math.min(330, innerWidth), height: 60 }, { id: 'chat', left: 0, top: 60, width: 260, height: 150 }]), () => {}) },
    ads: { isAvailable: () => true, declareScreens: note('declareScreens'), screen: note('screen'), hideScreen: note('hideScreen'), onBreakStart: sub('breakStart'), onBreakEnd: sub('breakEnd'), showRewarded: video },
    videoRewards: { getConfig: async () => ({ revive: { enabled: true, perRun: 1 }, items: undefined, popup: { showSec: 12 } }), watchRevive: () => video('revive'), watchItem: (id) => video(`item-${id}`), takePopupTurn: async () => false, popupDismissed: note('popupDismissed') },
    deathScreen: {
      show() {
        calls.push(['death'])
        let left = 4
        const subs = new Set()
        const t = setInterval(() => (left--, subs.forEach((fn) => fn(left)), left <= 0 && clearInterval(t)), 1000)
        return { onCountdown: (fn) => (subs.add(fn), fn(left), () => subs.delete(fn)), respawn: () => left <= 0 }
      },
      hide: note('deathHide'),
    },
    leaderboard: { define: note('define') },
    badges: { onEarned: sub('badge') },
  }
  window.__mock = { SDK, calls, fire, user }
}
