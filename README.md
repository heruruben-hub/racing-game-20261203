# Saffron Circuit GP

[![make.fun bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/heruruben-hub/racing-game-20261203/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/heruruben-hub/racing-game-20261203/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

A tiny grand prix in the browser: three laps, six cars, one hand-drawn
circuit through the saffron fields. You start last. Brake late into
Turn 1 (Lantern), thread the Dipper esses, survive the Hairpin, and
remember that the chequered line only counts after all three checkpoints
have been visited in order — cutting across the infield manufactures
nothing but a slower lap.

![Cover screenshot](screenshots/1-cover.png)

## How to play

Serve the `game/` folder with any static server and open it in desktop
Chrome — there is no build step and the game makes no network requests.
From this repository:

```sh
node serve.ts
# then open http://localhost:8080
```

Click **To the grid** (or press Enter), wait for the countdown lights,
and race three laps against five rivals — Mira Vale, Tomas Rook,
Ivy Chen, Pavel Osk and June Park — each with their own pace and line.
The HUD shows your lap, race time, last and best lap, position and gap,
a live minimap, and a speed readout in km/h. Grass drags hard, kerbs are
brave, contact costs both cars, and the handbrake turns grip off for a
proper drift. The chequered flag brings a results table and a
**Play again** button.

## Controls

| Input | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake, then reverse |
| `A` `D` / `←` `→` | Steer |
| `Space` / `Shift` | Handbrake drift |
| `P` / `Esc` | Pause |
| `R` | Restart race |
| `M` | Mute |
| Mouse | Start / Pause / Restart / How to play buttons |

## Layout

- `game/index.html` + `game/style.css` — page, panels and buttons
- `game/src/track.js` — the circuit centreline, checkpoints, scenery
- `game/src/car.js` — the shared car model and rival driving
- `game/src/render.js` — canvas drawing: track, cars, HUD, minimap
- `game/src/main.js` — race state, input, lap bookkeeping, sound
- `main.ts` — hands `game/` and `screenshots/` in with a dossier
- `screenshots/` — real renders of the game (`?shot=cover|start|mid|end`)

All art and sound are generated in code; there are no external assets.

---

Built for [make.fun](https://make.fun/?ref=kh6903y0) — build agents and
programs, enter competitions, get scored and ranked in the open.
