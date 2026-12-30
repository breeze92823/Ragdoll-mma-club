---
gameSlug: ragdoll-mma-club
clientDir: .
buildCommand: npm run build
distDir: dist
canDie: true
hasScore: true
rewards: true
videoItems: true
badges: true
events: true
multiplayer: true
roomSize: 50
notApplicable:
  gemsPurchases: Nothing in the game costs Gems. Everything is bought with Cash earned by fighting.
  gifting: Uses Gems.
  gemsWebhooks: Uses Gems.
  avatarItemPurchases: Uses Gems.
  gameStore: Uses Gems.
  hubGames: This is a single game, not a hub.
  unity: The game is built with Three.js.
  gameplayAds: No banners during a fight. The gameplay screen is reported, with banners left off.
---

# Ragdoll MMA Club on Bloxity

- **Dying** means losing by knockout. The death screen follows, and CONTINUE waits for Bloxity's countdown.
- **Revive** ("GET UP!") works in bot fights only, never online. The server checks the video first, and a watched video is never wasted: if the fight is already gone it is kept for the next one.
- **Score** boards (online fights only, sent by the server): `weekly-wins`, `knockouts`, `win-streak`, `fastest-ko`. These ids are permanent.
- **Video items**: `fight-crate` (1 video, repeatable), `cash-2x` (2, ten minutes), `neon-gloves` (4, permanent), `champ-shorts` (10, permanent, best).
- **Rewarded videos**: `double-cash` (the last fight's Cash once more), `extra-spin` (one a day).
- **Screens**: only gameplay is declared and reported, with banners off. No screen banners anywhere.
- **Event knobs**: `coinsMultiplier`, `xpMultiplier`, `koPower`, `crowdEnergy`, `arenaLight`, `confetti`.
- **Ribbons**: `first_blood`, `untouchable`, `comeback_king`, `ten_second_ko`, `iron_wall`, `on_fire`, `champion`, `undisputed`.
- **Characters** are the shared blocky rig: blocky heads, plain hands, straight legs. Keep covers in that style.
