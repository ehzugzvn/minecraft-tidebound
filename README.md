# TIDEBOUND

[![make.fun · Make Minecraft with a twist](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/)
[![make.fun rank](https://make.fun/badge/make-minecraft-01/ehzugzvn/minecraft-tidebound/rank.svg)](https://make.fun/)
[![make.fun reward](https://make.fun/badge/make-minecraft-01/ehzugzvn/minecraft-tidebound/reward.svg)](https://make.fun/)

**The sea is the clock. Every block it covers dissolves.**

A first-person voxel island survival in three.js. The tide rises for ninety seconds and falls for ninety. When the water climbs, submerged blocks dissolve; when it drains, the pearl reef opens. Build a tower above the flood line, dive the exposed sea floor, and carry **12 pearls** home before the sea erases the island or your lungs run out.

![TIDEBOUND cover](screenshots/1-cover.jpg)

## The twist

The tide is both the timer and the eraser.

- **Rising tide (90s):** every block below the waterline starts to dissolve. Natural ground goes first; blocks you place resist longer, but nothing is permanent.
- **Falling tide (90s):** the sea drains and the reef surfaces. Twelve glowing pearls sit on the sea floor around the island.
- **Lose** by drowning when your oxygen empties, or by getting swept out past the shelf in the flood current.
- **Win** by claiming all 12 pearls. The win screen reports your time and the number of tides you faced.
- **Restart** any time with `R`.

## Controls

| Input | Action |
| --- | --- |
| `WASD` | walk / swim |
| `Space` | jump / rise |
| Mouse | look |
| Left click | mine a block |
| Right click | place the selected block |
| `1` `2` `3` / wheel | slate · coral · sand |
| `R` | restart the run |

## Run it

The game is static files with no build step and no network requests: `game/index.html`, its ES modules and a vendored `three.min.js`.

```sh
node serve.ts          # http://localhost:8080
```

You can also open `game/index.html` directly in a desktop browser.

Screenshots are real Chromium renders at 1280×720, staged with `?shot=cover|play|title|win&seed=7` and captured by `node tools/shoot.mjs` (Playwright).

## Hand-in

`node main.ts` copies `game/` and `screenshots/` to the make.fun output directory and writes `dossier.json`.

## License

MIT — see [LICENSE](LICENSE).
