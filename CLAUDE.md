# Ragdoll MMA Club (frontend)

Browser fighting game: two fighters, one cage, ragdoll knockouts, online or against bots. The brief is `../GAME_BUILD_PROMPT.md` (rules and phases, always wins); the design and technical plan is `docs/PLAN.md`; external assets are listed in `CREDITS.md`.

## Repos
- Frontend (this repo): `C:\ThreeJS\Ragdoll-mma-club\Ragdoll-mma-club`
- Backend: `C:\ThreeJS\Ragdoll-mma-club\Ragdoll-mma-club-backend` (Colyseus + MongoDB, see its CLAUDE.md).
- Both are separate git repositories. **Pushing `main` or `dev` deploys**, so never push without asking.

## Current state
All phases of the brief are built. What was tested, what was not, and what the owner still has to set up is in `docs/FINAL_REPORT.md`.

## Rules that are easy to break
- No Gems or Robux anywhere: everything costs Cash (`$`).
- Never draw what Bloxity draws (menu, pause, settings, chat, emotes, avatar editor, invites, leaderboard button, sign-in), and keep the HUD out of `bloxity.onReservedAreas`.
- Keep the middle of the screen clear during fights.
- The server decides hits, damage, results, Cash, XP and unlocks.
- The game must run without the SDK or the server; no SDK call may throw.
- Never bind P (Bloxity's pause menu) or Ctrl combinations (Ctrl+W closes the tab). Escape opens the portal menu.
- Online, upgrades are worth at most 10%. Bot fights never count on leaderboards.
- Leaderboard, ribbon, knob and video item ids are permanent once deployed.

## Stack and commands
Vanilla Three.js + Vite + Rapier (`@dimforge/rapier3d-compat`, wasm inlined; `main.js` awaits its init at top level, hence `build.target: 'es2022'`). No React, no other engine.
- `npm run dev` / `npm run build`. `VITE_DEV_MODE=true` skips the Bloxity SDK/CDN. The parent folder's `.claude/launch.json` has `dev` (5173, real SDK), `dev-offline` (5174, no SDK) and `backend` (2567).
- On localhost the SDK logs one 404 for `/v1/domains/resolve`; that is its own lookup and harmless.
- Deploy: `.github/workflows/deploy.yml` uploads `dist/` to Bloxity Hosting (main = prod, dev = dev channel).

## Files (`src/`)
- `shared/`: **the rules both sides must agree on**, plain JavaScript: `moves.js` (combat numbers), `sim.js` (one fight, `step`), `bot.js`, `ladder.js` (career fighters), `economy.js` (Cash, XP, shop, crates, pass, dailies), `replay.js` (server check of bot fights), `pack.js` (snapshots). After any change run `npm run sync`: it copies the folder to the backend and stamps `version.js`. `sim.js` and `bot.js` may only use + - * / and sqrt/min/max/floor/abs, because browsers and Node must agree to the last bit (a test checks this).
- `main.js` boot and settings, `governor.js` automatic quality, `game.js` moves between main menu -> multiplayer screen or gym -> arena (`data-mode`: `menu`, `versus`, `lobby`, `fight`), `show.js` one whole match (walkouts, tape, face-off, fight, replay, winner), `store.js` the player's profile (server answers, or local rules when offline).
- `fight/`: `fight.js` turns events into effects, `fighter.js` animation (pose -> springs -> IK), `poses.js`, `ragdoll.js`, `gear.js`, `cast.js` (painted bot fighters), `referee.js`, `impact.js` (particles), `camera.js`, `controls.js`, `session.js` (offline fight), `replay.js` (knockout recording).
- `arena/`: `arena.js` cage, lights, screens; `crowd.js` GPU-animated crowd. `gym.js` + `lobby.js`: the lobby.
- Menus: `menuStage.js` is the 3D behind them (your fighter in the cage; the red and blue versus backdrop), `ui/home.js` the main menu and Daily Rewards, `ui/versus.js` the multiplayer screen and VS countdown, `ui/menu.js` the panels, `ui/art.js` all SVG art, `ui/home.css` their styles. FIGHT opens the multiplayer screen; there is no separate online button. `online.js` returns what `versus.js` may do (search, invite, watch, bot).
- `tutorial.js`: nine playable lessons with the real rules and a scripted partner (in the dodge lesson time stops until the first dodge, then runs slowly for the second; red shows only while a dodge works), and practice mode (combo list, partner stands / blocks / attacks). Starts from LEARN, which has a red dot until the first finished fight. `ui/keys.js` holds how each control is named and drawn; change it together with `fight/controls.js`. `ui/keyPanel.js` is the list of keys beside every fight (keyboard only; H hides it, saved as `hideKeys` in the profile).
- `net/`: `net.js` connection, `onlineSession.js` prediction, `remotePlayers.js`. `online.js`: matchmaking, challenges, rematch, spectating. `platform.js`: emotes, chat, ads, death screen, videos, events.
- `bloxity.js` and `bloxityRewards.js` are the only files that call the SDK. Nothing in them may throw.
- `audio.js`: every sound and all music are synthesised there. `ui/`: DOM interface; `layout.js` turns Bloxity's reserved areas into CSS variables.
- CSS class names are global: check `ui/ui.css` before adding a short one.

## How control works (fight rules)
- **Freeze:** a hit sets `state.stop`; no timer or movement runs until it is 0, but `listen` still hears presses.
- **Combos:** a strike that reached its target can go into the next strike or the guard `RULES.cancel` ticks later. `B` combos after `A` when `cancel + windup(B) < stagger(A)`. Three strikes make a string, then the attacker recovers; from the third hit in a row the victim's stagger is short. Tests cover both.
- **Buffer:** two presses, 8 ticks, not aged by freezes or stuns; being hit does not delete them, pressing guard while stunned does.
- **Power strikes:** crosses and kicks wait while the button is held (`charge`), then break any guard. **Dodge:** safe for 6 ticks; a dodged strike makes the next one landed a counter. **Overhand / uppercut:** a cross while moving in / back; every combo works with each of them.
- **Rage:** only from fighting (never sold), spent on one strike that only a dodge, a guard or distance stops. **Cage slam:** once per combo.
- Quick beats power, power beats a guard, a guard or dodge beats quick. Keep that when tuning.
- Press codes (what a button sends) and move numbers differ from 6 up: see the top of `moves.js`. Use `isCross` / `isPunch`, not `=== CROSS`.
- **Touch:** PUNCH, KICK, BLOCK, DODGE (and RAGE when full); gestures are in `ui/fightTouch.js`.
- **Perfect block:** only within 4 ticks of a fresh press of guard, never from holding it.
- After changing a number in `moves.js`, run `npm test`: single-strike mashing must keep losing to mid-level bots.

## Trying things locally
- `npm test` here and in the backend. `node test/players.mjs 3 150 60` in the backend adds scripted opponents (count, ping, seconds).
- Everything Bloxity: start the backend with the environment shown in its `test/mockBloxity.mjs`, then open `http://localhost:5174/?mock=Name`.
- In development `window.__game` has tools (`dev.js`): `sheet`, `film`, `strikes`, `perf`, `view`, `puppet`. Animation stops while the page is hidden; step it by hand with `__game.step(seconds)`.

## Mobile & responsive (required for every change)
The game must play on phones and tablets (portrait and landscape) as well as desktop. Treat a feature as unfinished until it works on touch and on a small screen.
- **Input**: every action needs a touch path, not just a key. Use Pointer Events (`pointerdown/move/up`, check `e.pointerType`), never mouse-only events. Layout (implemented in `src/touch.js`): left-thumb virtual joystick -> `inputState.move`, right-side drag -> `inputState.look`, on-screen buttons for actions, pinch -> `inputState.zoom`. Everything still feeds `inputState` in `src/input.js` so game code stays input-agnostic. Pointer lock does not exist on touch; never rely on it.
- **Detection**: decide touch UI with `matchMedia('(pointer: coarse)')` / `navigator.maxTouchPoints`, not the user agent. Show touch controls only on coarse pointers; a device can have both.
- **Layout/UI**: HUD and menus use relative units (`%`, `vw/vh`, `dvh`, `clamp()`) and flexbox/grid, no fixed pixel layouts. Tap targets >= 44px. Respect notches with `env(safe-area-inset-*)` (viewport already has `viewport-fit=cover`). Text readable at 360px width. No hover-only interactions. Add `touch-action: none` on the canvas and game controls so the browser does not scroll/zoom.
- **Resize/orientation**: anything sized to the screen (camera aspect, renderer, HUD) must react to `resize` (covers orientation changes). Use `visualViewport` where the on-screen keyboard or browser bars matter.
- **Performance**: mobile GPUs are weak. Respect the `graphics_quality` presets in `src/config.js` (cap DPR, shadow map size, draw distance); default to a lower preset on coarse-pointer devices. Avoid per-frame allocations; keep draw calls and texture sizes low.
- **Testing**: check every UI/input change at a phone viewport (e.g. 375x812 and landscape 812x375) with touch emulation, plus desktop, before calling it done.
