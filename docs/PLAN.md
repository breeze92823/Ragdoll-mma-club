# Ragdoll MMA Club: design and technical plan

Written in Phase 0 (2026-12-30) and kept as the record of the original plan. Where the build differs, `CLAUDE.md` and the code are right: the shared rules live in `src/shared/`, bot fights are checked by replaying the player's inputs, and the numbers below were rebalanced. Results are in `FINAL_REPORT.md`. `GAME_BUILD_PROMPT.md` in the parent folder holds the full brief and wins over this file. Numbers here are starting values to be tuned by play, not promises.

## 1. The game in one paragraph
Two fighters, one cage, 3 rounds of 60 seconds. Timing beats mashing: strikes cost stamina, blocks and counters are rewarded, and a knockout sends a full ragdoll flying. Players share a 16-person gym lobby, fight each other in the same room, and fight honest, clearly labelled bots when alone or offline. Everything is bought with Cash earned by fighting; nothing costs Gems.

Priorities when they conflict: **fight feel, then frame rate, then everything else.**

## 2. Combat module (Phase 1)
`src/combat/`: plain JavaScript, no rendering, no physics, no clock and no `Math.random`. One function advances the fight by one tick:

`step(state, inputA, inputB) -> events[]`

- **30 ticks per second**, all times stored in ticks. Any randomness comes from a seed inside `state`, so the same inputs always give the same fight (needed for replays, tests and prediction).
- `events` (`hit`, `blocked`, `perfectBlock`, `counter`, `whiff`, `rocked`, `guardBreak`, `knockdown`, `getUp`, `ko`, `roundEnd`...) are the only thing the picture and sound react to. Offline and online play therefore look the same.
- Fighters are points on the cage floor that always face each other. Reach is a fixed number per move, **never** read from the avatar, so long arms and tiny heads change nothing.
- Hit freeze is part of the rules since the Stage 1 control update (`state.stop`): both fighters and the clock hold for 1 to 4 ticks, on the server too, while presses are still heard. Slow motion exists only in the renderer.

Starting move table (1 tick = 33 ms):

| Move | Wind-up | Active | Recovery | Range m | Damage | Stamina | Target |
|---|---|---|---|---|---|---|---|
| Jab | 3 | 2 | 5 | 1.5 | 5 | 6 | head |
| Cross | 5 | 2 | 8 | 1.6 | 10 | 11 | head |
| Head kick | 10 | 3 | 14 | 1.9 | 20 | 22 | head |
| Body kick | 7 | 3 | 10 | 1.8 | 12 | 15 | body |
| Leg kick | 6 | 2 | 9 | 1.7 | 8 | 11 | legs |

Head, body and legs each start at 100; stamina at 100. Input buffer 5 ticks (about 150 ms). Perfect block: the first 4 ticks of a block. Counter: landing on an opponent in wind-up or recovery, 1.5x damage.

**Keeping two copies identical.** The two projects are separate git repositories, so a CI run of one cannot see the other. Therefore:
1. The frontend copy is the original; `npm run sync:combat` copies it to the backend and writes a hash file into both.
2. A test in each project fails if its copy does not match its hash, and compares both folders directly when they sit side by side.
3. On joining, client and server compare hashes. A mismatch disables online fights with a clear message instead of desyncing.

## 3. Picture and feel (Phases 1, 2 and 4)
- `player.glb` has 12 animated bones (hips, 2 spine, neck, 2 per limb). Attacks are pose keyframes in the existing `PoseBuffer`, timed from the move table.
- On top sits a spring layer: each hit pushes head, spine and hips in the hit direction, and springs pull them back. Controls stay sharp because the springs never touch the combat state.
- Knockdown and knockout swap to a Rapier ragdoll (capsules on the same bones, limited joints), launched by the final hit. Ragdolls run per client and are only visual.
- One `impact(event)` function owns freeze, flash, shake, sound, pop-up and vibration, so each hit type is tuned in one table.

## 4. Online (Phase 8)
- One Colyseus room, `gym`, 50 players, up to 25 fights. Lobby positions go through the shared state; fight snapshots are sent **only** to the two fighters and their spectators.
- Clients send inputs, never results. The local fighter reacts at once by running the same module ahead; the opponent is shown about 100 ms in the past; corrections are blended.
- Fairness at 150 ms ping: the server judges each strike and accepts a block pressed before impact on the defender's screen, up to a fixed limit of 4 ticks.
- Nobody is moved between rooms. Offline, the same module runs in the browser against a bot and the player is told progress is not saved.

## 5. Files to come
| Path | Purpose | Phase |
|---|---|---|
| `src/combat/` | Rules, move table, bots (also in the backend) | 1 |
| `src/fight/` | Fight controller, camera, impact effects, ragdoll | 1-4 |
| `src/arena/` | Cage, stands, GPU-animated crowd, lights, screens | 3 |
| `src/audio.js` | One Web Audio manager with volume groups | 1 basic, 4 full |
| `src/ui/` | HUD, touch layouts, results, shop, crates | 5-7 |
| `src/net.js` | Room connection, prediction, snapshots | 8 |

## 6. Look
Dark arena, bright cage. Red corner on the left, blue on the right; gold for stamina, highlights and rewards; black panels with bold italic text. Fighters are lit so skin keeps its colour (no white-out). All names, sponsors and logos are original: nothing from the references' "Ragdoll Fight Club", "RFC" or their sponsors.

## 7. Known problems inherited from the base
| Problem | State |
|---|---|
| `launch.json` pointed at a missing `Base-Game` folder | Fixed in Phase 0 |
| Room size 50 | Kept at 50, the Bloxity default (was 16 for a while), sent as `roomSize` |
| The client could write its own currency and progress | Fixed in Phase 0: `saveProgress` is gone, the server pays daily and spin prizes itself |
| Server trusts the `userId` sent by the client | **Open, Phase 8.** Do not deploy the backend before this is fixed |
| `master_volume` / `music_volume` not registered | Phase 1, with the first sounds (registering them earlier shows sliders that do nothing) |
| Emotes, chat bubbles, room reporter not wired | Phase 9 |
| Ads and Bloxity leaderboards not wired | Phase 10 |

## 8. Bloxity notes from the docs
- The hosting docs' deploy example sends `seatCap`; the newer SDK docs say never to. We send `roomSize` only.
- Token check: `POST {apiUrl}/v1/auth/game-token/verify` with the player's token and `{ gameSlug }`; use only the returned `user._id`. The slug must be this game's own.
- `loadingEnd()` must be called once, or players can be stuck on the loading screen when that option is on.
- Leaderboards, ribbons, event knobs and video items are declared and reported by the server with `BLOXITY_REPORT_TOKEN`, which hosting provides.
- Board, ribbon and video item ids are permanent: settle them before the first deploy.
- `BLOXITY_CODE_METADATA.md` is written in Phase 10 with the decisions in section 8 of the brief.

## 9. Performance baseline (end of Phase 0)
Empty hall, one avatar, High preset with bloom, laptop with Intel Iris Plus: 28 draw calls, about 60 fps at 592x1069 and 55 fps at 1920x1080. An empty room already misses 60 at full HD, so bloom with 4x anti-aliasing is too expensive for integrated graphics. Phase 3 needs automatic quality scaling and a cheaper glow. No real phone has been measured yet.

Download: about 0.93 MB of JavaScript (gzip), against a 10 MB budget.

## 10. Risks
- **Fight feel** decides the project. Phase 1 stays in simple shapes until it is approved.
- **Blocky rig:** limbs are rigid boxes with one elbow and knee joint, so reactions must read through big poses rather than detail.
- **Reference images:** none were available in Phase 0, only their description in the brief. They are needed before Phase 3 (arena) and Phase 5 (HUD).
