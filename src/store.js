import { act, readProfile, settleFight } from './shared/economy.js'

// The player's progress as the interface sees it. With a server connection every change is made
// there and only its answers are shown; without one the same rules run here on a profile that
// lasts until the page closes (nothing is written to the browser).
const listeners = new Set()
export const store = {
  profile: readProfile(null, Date.now()),
  remote: null, // net.js: { act(action) -> Promise<result> }
  get saved() {
    return !!this.remote?.saved
  },
  subscribe(fn) {
    listeners.add(fn)
    fn(this.profile)
    return () => listeners.delete(fn)
  },
  set(profile) {
    this.profile = profile
    for (const fn of listeners) fn(profile)
  },
  async act(type, args = {}) {
    const action = { type, ...args }
    if (this.remote) return this.remote.act(action)
    const res = act(this.profile, action, Date.now())
    if (res.ok) this.set(this.profile)
    return res
  },
  // Offline only: the server settles its own fights.
  settle(state, me, opts) {
    const res = settleFight(this.profile, state, me, { ...opts, now: Date.now() })
    this.set(this.profile)
    return res
  },
}
