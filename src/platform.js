import * as audio from './audio.js'
import * as bloxity from './bloxity.js'
import * as rewards from './bloxityRewards.js'
import { walkOf } from './avatar/clips.js'
import { myLook } from './avatar/build.js'
import { strike } from './fight/controls.js'
import { net } from './net/net.js'
import { RESET, REVIVE } from './shared/moves.js'
import { packInput } from './shared/sim.js'
import { VIDEO_ITEMS } from './shared/economy.js'
import { store } from './store.js'
import { button, el, esc, money } from './ui/dom.js'

// Bloxity woven into the game: emotes and chat in the lobby and around fights, friends, live
// events, ad breaks, the death screen and video rewards. Rewards are always given by the server.
export function installPlatform(game, ui) {
  const { lobby, menu, show, hud, arena, fighters } = game
  rewards.setup()

  // --- Avatar, walk and emotes ---
  const loadWalk = async () => {
    lobby.walk = await walkOf(myLook())
  }
  const relook = async () => {
    await game.refreshAvatar()
    await loadWalk()
    game.shareLook()
  }
  bloxity.onAvatarChanged(relook)
  bloxity.onProportionsChanged(relook)
  let signedIn = null
  bloxity.subscribeAuth((s) => {
    if (!!s.user === signedIn) return
    signedIn = !!s.user
    relook()
  })
  // Emotes work everywhere except while the fight is on.
  const fighting = () => !!game.fight && !game.fight.replay && ['fight', 'count'].includes(game.fight.session.state.phase)
  const mySide = () => (show.match && !show.match.spectator ? show.match.me : -1)
  rewards.onPlayerEvent((event, data) => {
    if (event === 'play_emote' && typeof data === 'string') {
      if (game.mode === 'fight' && (fighting() || mySide() < 0)) return
      ;(game.mode === 'fight' ? fighters[mySide()].emote : game.mode === 'lobby' ? lobby.emote : fighters[0].emote).play(data)
      net.send('emote', { id: data })
      if (game.mode === 'fight') {
        arena.crowd(0.9)
        audio.play('cheer', { gain: 0.6 })
      }
    } else if (event === 'stop_emote') {
      lobby.emote.stop()
      for (const f of fighters) f.emote.stop()
      net.send('emote', { id: '' })
    } else if (event === 'pointer_lock_changed' && data === false) document.exitPointerLock?.()
  })
  lobby.onMoved = () => {
    if (!lobby.emote.id) return
    lobby.emote.stop()
    net.send('emote', { id: '' })
  }
  // The other fighter's emotes come with the player list.
  let foeEmote = ''
  net.on('players', (state) => {
    const m = show.match
    if (!m?.online || game.mode !== 'fight') return
    m.people.forEach((p, i) => {
      if (p.sid === net.id) return
      const id = state.players?.get(p.sid)?.emote ?? ''
      if (id !== foeEmote) {
        foeEmote = id
        if (!fighting() && id) fighters[i].emote.play(id)
        else fighters[i].emote.stop()
      }
    })
  })
  // Bloxity's "Reset character": back to the spawn, or to your corner without healing.
  bloxity.onRespawnRequest(() => {
    if (game.mode === 'lobby') lobby.respawn()
    else if (fighting()) strike(RESET)
  })

  // --- Chat bubbles: over heads in the lobby, at the side during fights ---
  bloxity.onChat((m) => {
    if (game.mode === 'fight' && show.match) {
      const i = show.match.people.findIndex((p) => (m.isLocalPlayer ? p.sid === net.id || (!p.bot && !p.sid) : p.userId && p.userId === m.userId))
      if (i >= 0) hud.chat(i, m.short)
      return
    }
    if (m.isLocalPlayer) return bloxity.bubble(game.mode === 'lobby' ? lobby.group : fighters[0].group, m.short, 2.35)
    const v = game.others.byUser(m.userId)
    if (v) game.others.bubble(v, m.short)
  })

  // --- Friends and party ---
  let friends = new Set()
  const greeted = new Set()
  net.on('open', async () => {
    greeted.clear()
    friends = await rewards.friendIds()
    const party = (await rewards.partyMembers()).map((p) => p.userId)
    party.forEach((id) => friends.add(id))
    game.friends = friends
    game.versus.update()
    game.party = new Set(party)
  })
  net.on('players', (state) => {
    state.players?.forEach((p, id) => {
      if (id === net.id || !p.userId || greeted.has(id) || !friends.has(p.userId)) return
      greeted.add(id)
      if (game.idle) {
        audio.play('cheer', { gain: 0.7 })
        menu.toast(`${p.username} is in the gym!`)
      }
      if (game.party?.has(p.userId)) game.offerFight?.(id, `${p.username} from your party is here.`)
    })
  })

  // --- Live events: look and rewards set by Bloxity, passed on by the server ---
  let confetti = false
  game.applyKnobs = (values) => {
    for (const f of fighters) f.launchPower = values.koPower ?? 1
    show.crowdKnob = values.crowdEnergy ?? 1
    arena.setLightColor(values.arenaLight)
    confetti = values.confetti === true
  }
  net.on('knobs', (m) => game.applyKnobs(m.values ?? {}))
  let shower = 0
  const update = game.onUpdate
  game.onUpdate = (dt) => {
    update?.(dt)
    if (!confetti || game.mode !== 'fight' || fighting() || (shower -= dt) > 0) return
    shower = 0.4
    game.effects.burst('confetti', { x: (Math.random() - 0.5) * 5, y: 3.8, z: (Math.random() - 0.5) * 4 }, '#ffcf4a', 0.3)
  }

  // --- Ad breaks: bot fights stop, online fights cannot, so the fighter covers up by itself ---
  rewards.onAdBreak(
    () => {
      audio.setPaused('ad', true)
      game.adBreak = true
      const s = game.fight?.session
      if (s && !s.online) s.paused = true
      deathCard?.classList.add('hidden')
    },
    () => {
      audio.setPaused('ad', false)
      game.adBreak = false
      const s = game.fight?.session
      if (s && !s.online) s.paused = false
      deathCard?.classList.remove('hidden')
    },
  )
  show.inputFilter = (read) => (game.adBreak ? () => packInput(0, 0, 1) : read)

  // --- Which screen is open ---
  const screenOf = (m) => (m === 'menu' || m === 'versus' ? 'menu' : m === 'lobby' ? 'lobby' : 'gameplay')
  const setMode = game.setMode
  game.setMode = (m) => {
    setMode(m)
    rewards.screen(screenOf(m))
  }
  menu.on.panel = (id) => rewards.screen(id ? 'panel' : screenOf(game.mode))
  game.onResults = () => rewards.screen('results')
  game.onFightStart = () => {
    rewards.gameplay(true)
    rewards.screen('gameplay')
  }
  game.onFightEnd = () => rewards.gameplay(false)

  // --- Down and out: the death screen, and "GET UP!" in bot fights ---
  let deathCard = null
  game.fallen = async (fight, session) => {
    const bot = session && !session.online
    const config = bot ? await rewards.videoConfig() : null
    const canRise = bot && !session.state.revived && store.remote && rewards.adsAvailable() && config?.revive?.enabled !== false && (config?.revive?.perRun ?? 1) > 0
    return new Promise((done) => {
      const card = (deathCard = el('div', 'fallen', '<h2>KNOCKED OUT</h2>'))
      let ready = false
      const finish = (v) => {
        if (deathCard !== card) return
        deathCard = null
        card.remove()
        death.hide()
        done(v)
      }
      const go = button('Continue', 'gold big', () => ready && death.respawn() && finish(false))
      card.append(go)
      const death = rewards.deathScreen((n) => {
        ready = n <= 0
        go.disabled = !ready
        go.firstChild.textContent = ready ? 'Continue' : `Continue (${n})`
      })
      if (session?.state.revives > 0 && bot) {
        // A video watched earlier is still waiting to be used.
        card.append(button('Get up!', 'red big', () => rise()))
      } else if (canRise) {
        card.append(button('▶ Get up!', 'red big', async (b) => {
          b.disabled = true
          const v = await rewards.watchRevive()
          const r = v.token ? await net.request('video', { token: v.token }) : { ok: false }
          if (r.ok) {
            session.state.revives = 1
            return rise()
          }
          b.disabled = false
          menu.toast(r.reason === 'later' ? 'Saved for your next fight.' : v.why ?? 'That video could not be counted.')
        }))
      }
      const rise = () => {
        finish(true)
        strike(REVIVE)
      }
      ui.append(card)
      show.onStop = () => finish(false) // e.g. the connection to the fight is gone
    })
  }

  // --- Videos: double the Cash, one more spin, items ---
  const useVideo = async (ask) => {
    const v = await ask()
    if (!v.token) return { ok: false, text: v.why }
    const r = await net.request('video', { token: v.token })
    return r.ok ? r : { ok: false, text: 'That video could not be counted.' }
  }
  const videosOn = () => !!store.remote && rewards.adsAvailable()
  game.extraResults = (buttons, state) => {
    if (!videosOn() || state.result.method === 'FORFEIT') return
    const b = button('▶ Double the Cash', 'red', async () => {
      b.disabled = true
      const r = await useVideo(() => rewards.watchReward('double-cash'))
      if (r.ok) {
        audio.play('coin')
        b.firstChild.textContent = `+${money(r.got.cash)}`
      } else {
        b.disabled = false
        menu.toast(r.text)
      }
    })
    buttons.splice(buttons.length - 1, 0, b)
  }
  menu.on.extraSpin = () => {
    if (!videosOn() || store.profile.videos?.spinDay === Math.floor(Date.now() / 86_400_000)) return null
    const b = button('▶ Extra spin', 'red', async () => {
      b.disabled = true
      const r = await useVideo(() => rewards.watchReward('extra-spin'))
      if (!r.ok) {
        b.disabled = false
        menu.toast(r.text)
      }
    })
    return b
  }
  // Order, prices and what is on offer come from Bloxity's settings.
  let config = null
  const refreshConfig = async () => (config = await rewards.videoConfig())
  const offers = () => {
    const list = config?.items ?? VIDEO_ITEMS
    return list.filter((c) => c.enabled !== false).map((c) => ({ ...VIDEO_ITEMS.find((v) => v.id === c.id), ...c })).filter((v) => v.give && !(v.give.item && store.profile.owned.includes(v.give.item)))
  }
  const watchItem = async (v) => {
    menu.close()
    const r = await useVideo(() => rewards.watchItem(v.id))
    if (!r.ok) return menu.toast(r.text)
    audio.play(r.done ? 'levelUp' : 'coin')
    menu.toast(r.done ? `${v.name} is yours!` : `${v.name}: ${r.progress}/${v.videos}`)
  }
  menu.on.videoCards = () => {
    if (!videosOn() || !offers().length) return null
    const box = el('div', 'videos', '<h3>Watch and win</h3>')
    for (const v of offers()) {
      const n = store.profile.videos?.[v.id] ?? 0
      const row = el('div', 'up', `<div><b>${esc(v.name)}${v.best ? ' <em class="best">BEST</em>' : ''}</b><small>${esc(v.description)}</small><i class="bar"><u style="width:${(n / v.videos) * 100}%"></u></i></div>`)
      row.append(button(`▶ ${n}/${v.videos}`, 'red', () => watchItem(v)))
      box.append(row)
    }
    return box
  }
  // Now and then Bloxity lets the game offer one item, only at a quiet moment in the lobby.
  const popup = async () => {
    if (!['menu', 'lobby'].includes(game.mode) || menu.isOpen || menu.daily.isOpen || !videosOn() || ui.querySelector('.offer')) return
    if (!config) await refreshConfig()
    const list = offers()
    if (!list.length || !(await rewards.takePopupTurn())) return
    const v = list.find((x) => store.profile.videos?.[x.id] > 0) ?? list[0]
    const card = el('div', 'offer', `<b>${esc(v.name)}</b><small>FREE · ${store.profile.videos?.[v.id] ?? 0}/${v.videos} videos</small>`)
    const close = button('✕', 'close', () => {
      card.remove()
      rewards.popupDismissed()
    })
    card.append(button('▶ Watch', 'red', () => (card.remove(), watchItem(v))), close)
    ui.append(card)
    setTimeout(() => card.remove(), (config?.popup?.showSec ?? 12) * 1000)
  }
  setInterval(popup, 10_000)
  setInterval(refreshConfig, 60_000)
  net.on('open', refreshConfig)

  rewards.onRibbon(() => {
    audio.play('levelUp', { gain: 0.7 })
    audio.play('cheer', { gain: 0.6 })
    if (game.mode === 'fight') {
      arena.crowd(1)
      arena.flashes(1)
    }
  })
  loadWalk()
}
