import { gearFor } from './people.js'
import * as audio from './audio.js'
import * as bloxity from './bloxity.js'
import { connect, net, shareLook } from './net/net.js'
import { OnlineSession } from './net/onlineSession.js'
import { RemotePlayers } from './net/remotePlayers.js'
import { SCREEN } from './gym.js'
import { player } from './player.js'
import { store } from './store.js'
import { unpackLook } from './avatar/build.js'
import { button, el, esc } from './ui/dom.js'
import { championText, cupText, rivalText } from './ui/versus.js'

// Everything that involves other people: finding a fight, challenges, rematches, spectating, the
// lobby crowd, and what happens when the connection drops.
export function installOnline(game, ui) {
  const { lobby, menu, show, hud, cards } = game
  const others = new RemotePlayers(lobby.scene)
  const box = el('div', 'banner hidden')
  ui.append(box)
  let session = null // the online fight on screen (own or watched)
  let info = null
  let searching = false
  let rewardWaits = null
  let watching = false

  const banner = (text, ...buttons) => {
    box.classList.toggle('hidden', !text)
    box.innerHTML = text ? `<b>${text}</b>` : ''
    if (buttons.length) {
      const row = el('div', 'btns')
      row.append(...buttons)
      box.append(row)
    }
  }
  const canPlay = () => !!net.room && net.matches

  // --- Finding a fight: the screen is ui/versus.js ---
  const search = (on) => {
    searching = on && canPlay()
    net.send('queue', { on: searching })
    if (on) game.versus.go('search')
  }
  game.search = search
  game.searching = () => searching
  net.on('offerBot', () => {
    if (searching && game.mode === 'versus') game.versus.offer()
  })

  // No real player nearby: the next Rookie Cup opponent steps in.
  net.on('cup', () => {
    if (!searching || game.mode !== 'versus' || session) return
    searching = false
    game.botFight('cup')
  })

  // --- Bot fights are checked by the server ---
  // step: a career fighter; null: a sparring bot about as good as you, 'cup': the next Rookie Cup
  // opponent; the server picks those two.
  game.beginBot = async (step) => {
    if (!net.room || !net.matches) return null
    const r = await net.request('botStart', step === null ? { spar: true } : step === 'cup' ? { cup: true } : { step })
    return r.ok ? r : null
  }
  game.endBot = async (log) => {
    const r = await net.request('botEnd', { log })
    if (r.ok) return r.res
    throw new Error(r.reason)
  }
  game.quitBot = () => net.send('botQuit')

  // --- Challenges ---
  const challenge = async (v) => {
    const name = v.p.username
    const r = await net.request('challenge', { to: v.id })
    menu.toast(r.ok ? `Challenge sent to ${name}` : `${name} is busy`)
  }
  net.on('challenge', (m) => {
    if (!game.idle) return
    audio.play('bell', { gain: 0.6 })
    const reply = (yes) => async () => {
      banner('')
      const r = await net.request('answer', { from: m.from, yes })
      if (yes && !r.ok) menu.toast('Too late, they are gone.')
    }
    banner(`${esc(m.name)} challenges you!`, button('Fight', 'gold', reply(true)), button('Not now', '', reply(false)))
    setTimeout(() => box.textContent.includes(m.name) && banner(''), m.seconds * 1000)
  })
  // Party members get a fight offered as soon as they are in the same gym.
  game.offerFight = (id, text) => {
    if (!game.idle || searching) return
    banner(esc(text), button('Challenge', 'gold', () => (banner(''), net.request('challenge', { to: id }))), button('Later', '', () => banner('')))
  }
  net.on('declined', (m) => (game.mode === 'versus' ? game.versus.declined(m.name) : menu.toast(`${m.name} said not now`)))
  lobby.spots.push(() => {
    if (!canPlay()) return null
    const v = others.nearest(player.position.x, player.position.z)
    if (v && !v.p.busy) return { label: `CHALLENGE ${v.p.username.toUpperCase()}`, run: () => challenge(v) }
    const live = [...(net.room.state?.fights?.keys() ?? [])]
    if (live.length && Math.hypot(player.position.x - SCREEN.x, player.position.z - SCREEN.z) < 6) return { label: 'WATCH LIVE', run: () => watch(live[Math.floor(Math.random() * live.length)]) }
    return null
  })

  // --- People ---
  const person = (sid, corner) => {
    const p = net.players?.get(sid)
    if (sid === net.id) return { ...game.me(), colors: gearFor(store.profile.gear, corner), sid }
    const keys = ['gloves', 'shorts', 'wraps', 'walkout', 'ko', 'pose']
    const ids = (p?.gear ?? '').split(',')
    const gear = Object.fromEntries(keys.map((k, i) => [k, ids[i]]))
    const look = unpackLook(p?.avatar)
    return { sid, name: p?.username || 'Fighter', pfp: p?.pfp ?? '', userId: p?.userId ?? '', look: look || p?.outfit ? { ...look, outfit: p?.outfit } : null, colors: gearFor(gear, corner), fx: game.fxOf(gear), wins: p?.wins ?? 0, losses: p?.losses ?? 0 }
  }

  // --- The match ---
  const waitLive = () => new Promise((done) => {
    const t0 = performance.now()
    const look = () => {
      if (!session || session.live || performance.now() - t0 > 40000) return done()
      setTimeout(look, 40)
    }
    look()
  })
  async function play(m) {
    searching = false
    banner('')
    menu.close()
    info = m
    watching = false
    const me = m.corner
    const people = m.seats.map((sid, i) => person(sid, i))
    const s = (session = new OnlineSession(m, me))
    if (!m.late) audio.play('bell')
    await game.dressFighters(people)
    if (session !== s) return
    if (!m.late && !m.started) {
      // Out of the shadow and into the countdown.
      show.stop()
      game.setMode('versus')
      game.menuStage.versus(true)
      game.menuStage.flurry()
      const card = (p, i) => {
        const x = net.players?.get(m.seats[i])
        return { name: p.name, pfp: p.pfp, level: x?.level ?? 1, wins: x?.wins ?? 0, losses: x?.losses ?? 0, rank: x?.rank ?? 0, title: x?.title ?? '' }
      }
      await game.versus.reveal(people.map(card), null, [m.champion && championText(m.champion, me), m.cup && cupText(m.cup), m.rival && rivalText(m.rival)].filter(Boolean).join(' · '))
      if (session !== s) return
    }
    game.setMode('fight')
    let voted = false
    const state = await show.run({
      people, me, online: true, late: m.late || m.started, full: false,
      session: () => s,
      onSkip: () => {
        if (voted) return
        voted = true
        net.send('skip')
        cards.showSkip(() => {}, 'Waiting for them…')
      },
      ready: async () => {
        net.send('ready')
        if (!s.live) hud.notice(`Waiting for ${people[1 - me].name}…`)
        await waitLive()
        hud.notice('')
      },
      onStart: (f) => game.onFightStart?.(f, { online: true }),
      onEnd: (st) => game.onFightEnd?.(st, { online: true }),
      fallen: (f) => game.fallen?.(f, s),
    })
    hud.notice('')
    if (!state || session !== s) return
    session = null
    game.results({
      state, me, people, pending: reward(m.fight), next: () => game.multiplayer(true),
      again: state.result.method === 'FORFEIT' ? null : async () => {
        const r = await net.request('rematch')
        if (!r.ok) menu.toast('Your opponent has moved on.')
        if (!r.ok || r.waiting) game.home()
        if (r.waiting) banner(`Rematch asked. Waiting for ${esc(people[1 - me].name)}…`, button('Never mind', '', () => banner('')))
      },
    })
  }
  net.on('matched', (m) => {
    if (m.late && session && session.id === m.fight) return session.resync(m) // back after a short drop
    play(m)
  })
  net.on('snap', (m) => session?.snap(m))
  net.on('over', (m) => {
    if (session?.id === m.fight) session.finish(m.state)
  })
  net.on('skipped', () => show.skip())
  net.on('wantsSkip', (m) => cards.skipBtn.classList.contains('hidden') || (cards.skipBtn.firstChild.textContent = `Skip (${m.name} wants to)`))
  net.on('rematch', (m) => {
    menu.toast(`${m.name} wants a rematch!`)
    audio.play('bell', { gain: 0.5 })
  })
  // The reward can arrive before or after the results screen asks for it.
  let lastReward = null
  net.on('reward', (r) => {
    if (rewardWaits) rewardWaits(r)
    else lastReward = r
    rewardWaits = null
  })
  const reward = () => new Promise((ok, fail) => {
    const take = (r) => {
      if (r.rival) menu.toast(`New rival: ${r.rival}. You two keep it close!`)
      if (r.ok) ok(r.res)
      else fail(new Error(r.reason))
    }
    if (lastReward) {
      take(lastReward)
      lastReward = null
      return
    }
    rewardWaits = take
    setTimeout(() => fail(new Error('late')), 12000)
  })
  net.on('away', (m) => {
    if (!session || watching) return
    const them = person(info.seats[1 - info.corner], 1 - info.corner).name
    hud.notice(m.seconds > 0 ? `${them} lost the connection: ${m.seconds}s to come back` : '')
  })

  // --- Spectating ---
  async function watch(id) {
    const m = await net.request('watch', { fight: id })
    if (!m.ok) return menu.toast('That fight is over.')
    info = m
    watching = true
    const people = m.seats.map((sid, i) => person(sid, i))
    const s = (session = new OnlineSession(m, 0, true))
    await game.dressFighters(people)
    if (session !== s) return
    game.setMode('fight')
    const leave = () => {
      net.send('watch', { fight: '' })
      session = null
      watching = false
      game.home()
    }
    const run = show.run({ people, me: 0, online: true, late: true, spectator: true, session: () => s })
    cards.showSkip(leave, 'Leave')
    const state = await run
    if (state && session === s) leave()
  }
  game.watch = watch

  // --- Lobby crowd and screen ---
  let poseT = 0
  let screenT = 0
  const sent = {}
  game.onUpdate = (dt) => {
    others.update(game.mode === 'lobby' ? dt : 0)
    poseT -= dt
    if (poseT <= 0 && net.room && game.mode === 'lobby') {
      poseT = 0.1
      const p = player.position
      const m = { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +player.facing.toFixed(2), speed: +(lobby.speed ?? 0).toFixed(1) }
      if (Object.keys(m).some((k) => m[k] !== sent[k])) {
        Object.assign(sent, m)
        net.send('pose', m)
      }
    }
    screenT -= dt
    if (screenT <= 0) {
      screenT = 0.5
      const f = [...(net.room?.state?.fights?.values() ?? [])][0]
      // The gym champion shares the screen with the live fights.
      const st = net.room?.state
      const champ = st?.champion ? st.players?.get(st.champion) : null
      if (champ && (!f || Math.floor(performance.now() / 7000) % 2)) lobby.gym.screen([{ text: 'GYM CHAMPION', color: '#ffcf4a', size: 84 }, { text: champ.username.toUpperCase() }, { text: `${st.champStreak} WINS IN A ROW`, color: '#ff8a80', size: 70 }])
      else if (!f) lobby.gym.screen(null)
      else {
        const n = (sid) => (net.players?.get(sid)?.username ?? '').toUpperCase()
        lobby.gym.screen([{ text: `LIVE · ROUND ${f.round} · ${f.clock}`, color: '#ff3a30', size: 74 }, { text: `${n(f.a)}  ${f.hpA}%`, color: '#ff8a80' }, { text: 'VS', size: 60 }, { text: `${n(f.b)}  ${f.hpB}%`, color: '#8ab4ff' }])
      }
    }
  }
  net.on('dethroned', (m) => {
    if (!game.idle) return
    audio.play('roar', { gain: 0.5 })
    menu.toast(`${m.by} ended ${m.name}’s streak of ${m.streak} and takes $${m.bounty}!`)
  })
  // Everybody placed this season who is in this gym, best first.
  menu.on.gymRanks = () => {
    const list = []
    net.players?.forEach((p, id) => p.rank && list.push({ name: p.username, points: p.rank - 1, me: id === net.id, crown: net.room.state?.champion === id }))
    return list.sort((a, b) => b.points - a.points).slice(0, 10)
  }
  let crowned = ''
  const known = new Set()
  net.on('players', (state) => {
    others.sync(state)
    const champion = state.champion ?? ''
    if (champion !== crowned) {
      crowned = champion
      if (champion && game.idle) menu.toast(champion === net.id ? 'You are the gym champion! Everybody wants your streak now.' : `${state.players?.get(champion)?.username ?? 'Somebody'} is the gym champion`)
    }
    state.players?.forEach((p, id) => {
      if (id === net.id || known.has(id) || !p.username) return
      known.add(id)
      if (p.userId) bloxity.playerSeen(p.username, joinedAt < performance.now() - 3000)
    })
    game.versus.update()
    const names = []
    state.players?.forEach((p) => names.push(p.username))
    bloxity.setRoomPlayers(names)
  })
  let joinedAt = Infinity
  net.on('open', () => {
    joinedAt = performance.now()
    known.clear()
  })

  // --- Connection ---
  net.on('dropped', () => {
    if (session) hud.notice('Connection lost. Getting you back in…')
  })
  net.on('back', () => hud.notice(''))
  net.on('hello', () => {
    // Still on the search screen from before the connection: join the queue now.
    if (canPlay() && !searching && !session && game.mode === 'versus' && game.versus.isOpen && !game.versus.revealing && game.versus.view === 'search') search(true)
    game.versus.update()
  })
  net.on('free', () => {
    if (session && !watching) {
      session = null
      game.home()
      menu.toast('The fight ended while you were away.')
    }
  })
  net.on('closed', () => {
    others.clear()
    banner('')
    searching = false
    game.versus.update()
    if (session) {
      session = null
      game.home()
      menu.toast('Connection lost. You can keep fighting bots.')
    }
  })
  net.on('replaced', () => menu.toast('This account is playing in another window.'))
  net.on('trouble', (m) => menu.toast(m.what === 'save' ? 'Your save could not be loaded. Nothing is lost, but nothing is saved right now.' : 'Could not check your login. Playing as a guest.'))

  game.net = net
  game.others = others
  game.shareLook = shareLook
  game.onlineFight = () => (watching ? null : session)
  setTimeout(connect) // after the multiplayer screen exists
  return {
    online: canPlay,
    stale: () => net.stale,
    quick: () => search(true),
    stop: () => search(false),
    bot: () => (canPlay() ? game.spar() : game.career(Math.min(store.profile.step, 19))),
    watch,
    invite: async (id) => (await net.request('challenge', { to: id })).ok,
    people(friendsOnly) {
      const list = []
      net.players?.forEach((p, id) => {
        if (id === net.id || !p.username || (friendsOnly && !game.friends?.has(p.userId))) return
        const live = p.busy && net.room.state?.fights?.has(p.busy)
        list.push({ id, name: p.username, pfp: p.pfp, level: p.level, wins: p.wins, losses: p.losses, rank: p.rank, crown: net.room.state?.champion === id, busy: p.busy === 'bot', fight: live ? p.busy : '' })
      })
      return list
    },
  }
}
