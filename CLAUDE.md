# Ragdoll MMA Club (frontend)

Browser fighting game: two fighters, one cage, ragdoll knockouts, online or against bots. The brief is `../GAME_BUILD_PROMPT.md` (rules and phases, always wins); the design and technical plan is `docs/PLAN.md`; external assets are listed in `CREDITS.md`.

## Repos
- Frontend (this repo): `C:\ThreeJS\Ragdoll-mma-club\Ragdoll-mma-club`
- Backend: `C:\ThreeJS\Ragdoll-mma-club\Ragdoll-mma-club-backend` (Colyseus + MongoDB, see its CLAUDE.md). The frontend does not connect to it yet: `net.js` arrives in Phase 8.
- Both are separate git repositories. **Pushing `main` or `dev` deploys**, so never push without asking.

## Current state: end of Phase 0
A clean base: the player's Bloxity avatar walks around a placeholder gym hall. There is no fighting, HUD, audio or networking yet. Phase 1 (fight feel) is next.

## Rules that are easy to break
- No Gems or Robux anywhere: everything costs Cash (`$`).
- Never draw what Bloxity draws (menu, pause, settings, chat, emotes, avatar editor, invites, leaderboard button, sign-in), and keep the HUD out of `bloxity.onReservedAreas`.
- Keep the middle of the screen clear during fights.
- The server decides hits, damage, results, Cash, XP and unlocks.
- The game must run without the SDK or the server; no SDK call may throw.
- Never bind P (Bloxity's pause menu) or Ctrl combinations (Ctrl+W closes the tab). Escape opens the portal menu.

## Stack and commands
Vanilla Three.js + Vite + Rapier (`@dimforge/rapier3d-compat`, wasm inlined; `main.js` awaits its init at top level, hence `build.target: 'es2022'`). No React, no other engine.
- `npm run dev` / `npm run build`. `VITE_DEV_MODE=true` skips the Bloxity SDK/CDN. The parent folder's `.claude/launch.json` has `dev` (5173, real SDK), `dev-offline` (5174, no SDK) and `backend` (2567).
- On localhost the SDK logs one 404 for `/v1/domains/resolve`; that is its own lookup and harmless.
- Deploy: `.github/workflows/deploy.yml` uploads `dist/` to Bloxity Hosting (main = prod, dev = dev channel).

## Files (`src/`)
- `config.js`: every tunable. Identity (`GAME_SLUG` = `ragdoll-mma-club`, must match the game registered on Bloxity), `GYM`, `SPAWN`, `PHYSICS`, `PLAYER_DIMS`, `LIGHT`, `GRAPHICS_PRESETS`, `BLOOM`, `NEON`, `TOUCH`, `CAMERA`, `SETTINGS`, and the rig (`RIG*`, `PROPORTIONS`, `ANIM`).
- `main.js`: boot order = Bloxity SDK -> renderer -> Rapier -> gym hall, lighting, player body -> avatar (async, swaps in when ready) -> loop. `__game` (dev only) exposes `player`, `scene`, `renderer`, `camera`, `postfx`, `bodies`, `toggleMode`, `teleport(x, y, z, facing)`.
- `gym.js`: `buildGym(scene)`, the placeholder hall (floor, walls, red and blue light strips) baked to one mesh per material, plus box colliders. Red corner at -X, blue at +X.
- `lighting.js`: fill light, image-based environment, a shadowed key light that follows the player, red and blue end lights.
- `bloxity.js`: the only file that calls the Bloxity SDK. Init, loading steps, auth (user/guest), settings, avatar and proportion events, `respawn_request`, reserved areas, and matchmaker helpers for the future net layer (`resolveServerEndpoint`, `locateRoom`, `updateRoom`).
- **Player**: `player.js` kinematic capsule + Rapier `KinematicCharacterController`, own gravity and jump (coyote time + buffer). `player.position` is the feet; `player.renderPosition` is interpolated for drawing. `camera.js` third-person chase cam and first person; `modes.js` switches between them (V). `input.js` feeds `inputState`; `touch.js` + `touch.css` are the touch controls.
- `avatar/`: `character.js` (player.glb or a procedural fallback), `loader.js` (Bloxity cosmetics + proportions from the CDN, `cdn.js`), `rig.js` + `animator.js` (procedural poses; tunables in `ANIM`).
- `physics.js`: Rapier world, fixed 60 Hz step with an accumulator; meshes bound with `bindMesh`/`addDynamic` are interpolated. Static geometry uses `addFixed`. `segmentClear` is the camera's ray against static colliders.
- `postfx.js`: bloom, High/Ultra presets only. `propkit.js`: `std`, `glow`, `neon`, `put`, `solidBox`, `label`. `bake.js`: merges a group's static meshes to one mesh per material. `textures.js`: noise, normal maps and canvas painters.
- Lobby controls for now: WASD/arrows, Shift sprint, Space jump, mouse look, wheel zoom, V mode, R respawn. Fight controls (section 4 of the brief) replace several of these in Phase 1.
- Graphics: `graphicsPreset(name)` resolves the preset. On coarse pointers every preset is capped by `MOBILE_GRAPHICS_CAP` (no bloom), because the SDK sends `High` itself.

## Mobile & responsive (required for every change)
The game must play on phones and tablets (portrait and landscape) as well as desktop. Treat a feature as unfinished until it works on touch and on a small screen.
- **Input**: every action needs a touch path, not just a key. Use Pointer Events (`pointerdown/move/up`, check `e.pointerType`), never mouse-only events. Layout (implemented in `src/touch.js`): left-thumb virtual joystick -> `inputState.move`, right-side drag -> `inputState.look`, on-screen buttons for actions, pinch -> `inputState.zoom`. Everything still feeds `inputState` in `src/input.js` so game code stays input-agnostic. Pointer lock does not exist on touch; never rely on it.
- **Detection**: decide touch UI with `matchMedia('(pointer: coarse)')` / `navigator.maxTouchPoints`, not the user agent. Show touch controls only on coarse pointers; a device can have both.
- **Layout/UI**: HUD and menus use relative units (`%`, `vw/vh`, `dvh`, `clamp()`) and flexbox/grid, no fixed pixel layouts. Tap targets >= 44px. Respect notches with `env(safe-area-inset-*)` (viewport already has `viewport-fit=cover`). Text readable at 360px width. No hover-only interactions. Add `touch-action: none` on the canvas and game controls so the browser does not scroll/zoom.
- **Resize/orientation**: anything sized to the screen (camera aspect, renderer, HUD) must react to `resize` (covers orientation changes). Use `visualViewport` where the on-screen keyboard or browser bars matter.
- **Performance**: mobile GPUs are weak. Respect the `graphics_quality` presets in `src/config.js` (cap DPR, shadow map size, draw distance); default to a lower preset on coarse-pointer devices. Avoid per-frame allocations; keep draw calls and texture sizes low.
- **Testing**: check every UI/input change at a phone viewport (e.g. 375x812 and landscape 812x375) with touch emulation, plus desktop, before calling it done.
