# Final report (2026-12-30)

All testing was local, on a Windows laptop with Intel Iris Plus graphics. Nothing has been deployed or pushed, so nothing has run on Bloxity itself.

"Stand-in" means the local fake of Bloxity's SDK and API in this project, written from the public docs. It proves the game's side, not Bloxity's.

## Bloxity integrations

| Integration | Status | Where in the code | How it was tested | What you still need to do |
|---|---|---|---|---|
| SDK start, loading and gameplay signals | Done, needs testing on Bloxity | `bloxity.js`, `platform.js` | Real SDK on localhost; signals seen in the stand-in | - |
| Login, name, picture | Done, needs testing on Bloxity | `bloxity.js`, `net/net.js` | Real SDK gave a guest name and picture; signed-in only with the stand-in | - |
| Verified identity | Done, needs testing on Bloxity | backend `identity.ts` | Automatic tests (a forged id opens nothing); stand-in | - |
| Saves | Done, needs testing on Bloxity | backend `profiles.ts` | Automatic tests with a fake database. No real MongoDB was available | - |
| Avatar, accessories, proportions, custom characters | Done, needs testing on Bloxity | `avatar/build.js`, `avatar/loader.js` | Only the default look was seen. The dressing kit was not run | Try several signed-in accounts |
| Walking animations | Done, needs testing on Bloxity | `avatar/clips.js` | Not run: no bought walk was available | Try an account with a walk |
| Emotes | Done, needs testing on Bloxity | `avatar/clips.js`, `platform.js` | One emote in the lobby with the stand-in. In fights: not run | - |
| Chat bubbles | Done, needs testing on Bloxity | `platform.js`, `ui/hud.js` | Own lobby bubble with the stand-in. Other players and fights: not run | - |
| Friends and join toasts | Done, needs testing on Bloxity | `online.js`, `platform.js` | Not run | - |
| Rooms, invites, Open Rooms | Done, needs testing on Bloxity | `net/net.js`, backend `legion-room-reporter.ts` | `updateRoom` seen; joining by link not run | - |
| Party play | Done, needs testing on Bloxity | `platform.js` | Not run. Members are offered a fight; the mini tournament was **not built** | - |
| CrazyGames, Play with Friends | Done, needs testing on Bloxity | backend `profiles.ts` | Guest progress moving to an account: automatic test. Private rooms are made by Bloxity | - |
| Leaderboards | Done, needs testing on Bloxity | backend `bloxity.ts` | Automatic tests; accepted by the stand-in | - |
| Ribbons | Done, needs testing on Bloxity | `shared/economy.js`, backend `bloxity.ts` | First Blood awarded once with the stand-in | Emoji are used as pictures; add images if you want |
| Events and knobs | Done, needs testing on Bloxity | backend `bloxity.ts`, `platform.js` | Limits tested automatically; four changed live with the stand-in | - |
| Settings | Done, needs testing on Bloxity | `main.js` | Defaults read from the real SDK; portal changes not run | - |
| Player events | Done, needs testing on Bloxity | `platform.js` | Emote events only. Reset character and pointer lock: not run | - |
| Ad breaks | Done, needs testing on Bloxity | `platform.js` | Bot fight pauses, sound stops, both resume (stand-in). Automatic block online: not run | - |
| Rewarded ads | Done, needs testing on Bloxity | `platform.js`, backend `GymRoom.ts` | Double Cash paid exactly once (stand-in). Extra spin: button only | - |
| Screen ads | Done, needs testing on Bloxity | `bloxityRewards.js` | Reported screens seen; real banner places not | Check banners do not cover buttons |
| Death screen | Done, needs testing on Bloxity | `platform.js` | Countdown and CONTINUE with the stand-in | - |
| Revive video | Done, needs testing on Bloxity | `platform.js`, `shared/sim.js` | GET UP! works once per fight; the server's replay check matches | - |
| Video items | Done, needs testing on Bloxity | `platform.js`, backend `GymRoom.ts` | Fight Crate with the stand-in; Neon Gloves in automatic tests | - |
| Gems, gifting, Gems webhooks, avatar purchases, Game Store | Not applicable | - | - | They use Gems, which this game does not have |
| Hub games, Unity | Not applicable | - | - | Single Three.js game |
| Bloxity `audit_sdk` check | Not done | - | The `boxity` connection needs your sign-in | Sign in with `/mcp`, then ask for the audit |
| Cover images | Not done | - | - | Landscape 1920x1080 and square 800x800, blocky style |

## The game

| Part | Result |
|---|---|
| Automatic tests | 29 in the frontend, 26 in the backend, all passing |
| Online | 16 test clients in 8 fights held 29.8 ticks a second using about 10% of one processor core |
| 150 ms ping | Own strikes start at once; typical correction 0.2 cm, 95% under 24 cm. A block in time on the player's screen counts; a late one does not |
| Memory | Ten bot fights in a row: no growth |
| Sound | Peak 0.83 of full scale in a deliberate overload, no clipping. **Nobody has listened to it yet** |
| Download | 3.2 MB unpacked |

| Performance in a fight (Iris Plus) | Draw calls | Triangles | Time per frame |
|---|---|---|---|
| Full HD, High | 95 | 86k | 26 ms (38 fps) |
| Full HD, Medium | 78 | 64k | 13.5 ms (74 fps) |
| Phone-sized window, phone settings | 82 | 58k | 5.5 ms |

High is too much for this laptop at full HD. The game notices within seconds and steps down until it is smooth. **No real phone was tested.**

## Known gaps
- No reference images arrived. The look follows the descriptions in the brief.
- Fight feel was judged from still frames and numbers, never by a person playing.
- Real players' bodies are not known, so their age, height, weight and reach on the tape are the same made-up values for everybody.
- The backend's Docker image was not built here.

## What only you can set up
1. On Bloxity, register the game with the slug `ragdoll-mma-club`.
2. In **both** GitHub repositories, under Settings > Secrets and variables > Actions: variable `LEGION_GAME_ID` = `ragdoll-mma-club`, secret `LEGION_DEPLOY_TOKEN` = the token from My Games.
3. Push `dev` first (it deploys to the dev channel), test there, then `main`.
4. After the first backend deploy, make its GitHub package (GHCR) public once.
5. Before that first deploy, check the leaderboard, ribbon and video item ids in `BLOXITY_CODE_METADATA.md`: they can never be renamed.
6. In the dashboard, look at leaderboards, video rewards and screen ads, and add the covers.

Bloxity's hosting provides `MONGODB_URI`, `BLOXITY_REPORT_TOKEN` and the other server variables by itself.
