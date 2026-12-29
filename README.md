# Battle of Enfeil · Stone Burner

A single-player, third-person 3D browser game with one mission that takes about five to six minutes on a successful run. Descend from orbit to the planet Enfeil and storm the beach with your squad. Survive a single orbital strike in the trench, then take the two-handed Shield Breaker from the supply crate. When the shield reseals, haul the Stone Burner through it and detonate it beneath Okimora.

**Flash and sound warning** — The orbital strike fills the screen with bright yellow light and has a strong bass impact.

**60-second cinematic trailer** · [1080p MP4 (191 MB)](docs/videos/battle-of-enfeil-trailer.mp4) · [720p MP4 (23 MB)](docs/videos/battle-of-enfeil-trailer-720p.mp4)

![Six soldiers charge across the beach as Okimora's barrage throws two others into the air](docs/screenshots/beach-charge.webp)

| Beach landing | Incoming warhead |
| --- | --- |
| ![The squad runs up the beach toward cover under fire from Okimora](docs/screenshots/07-beach-landing.webp) | ![A small warhead trails a thin line of smoke as it drops straight toward the top of the shield](docs/screenshots/incoming.webp) |
| **Infantry armor** | **Handheld Shield Breaker** |
| ![Two soldiers in sealed helmets and ribbed armor run past a burning landing craft](docs/screenshots/helmet.webp) | ![The player shoulders the Shield Breaker with all three blue charge indicators lit](docs/screenshots/gun-lit.webp) |

<details>
<summary>More mission screenshots</summary>

![The player fires the Shield Breaker at Okimora as a burning landing craft falls beside the shield](docs/screenshots/firing.webp)

| Orbital descent | Landing craft under fire |
| --- | --- |
| ![Landing craft fly in formation over Enfeil](docs/screenshots/02-orbit.webp) | ![Flames and smoke rise from the scorched hull of a grounded landing craft](docs/screenshots/hull-ablaze.webp) |
| **Six-port salvo** | **Lingering muzzle smoke** |
| ![All six of Okimora's firing ports light up the battlefield in the rain](docs/screenshots/32-okimora-six-ports.webp) | ![Smoke drifts from the ports after Okimora stops firing](docs/screenshots/34-smoke-after-firing.webp) |
| **Hauling the Stone Burner** | **Walking through the shield** |
| ![The player pulls the Stone Burner sled across the battlefield under incoming fire](docs/screenshots/19-hauling.webp) | ![The player walks the sled through the blue layers of Okimora's shield](docs/screenshots/21-crossing-shield.webp) |

</details>

[Download the original v0.1.0 gameplay recording](https://github.com/oscarqht/battle-of-enfeil/releases/download/v0.1.0/full-mission.mp4) (5 min 29 sec, 720p at 60 fps, with game audio)

## Getting started

You need Node.js 22.18 or later and a desktop browser with WebGL 2. Chrome is recommended and has been tested through the full mission. WebKit was tested in individual stages. Firefox remains unverified.

```bash
git clone https://github.com/oscarqht/battle-of-enfeil.git
cd battle-of-enfeil
npm ci
npm start
```

`npm start` builds the game and opens it in your browser. For development, run `npm run dev` and open http://localhost:5273.

Only the trailers use [Git LFS](https://git-lfs.com/). If your clone contains small pointer files in `docs/videos`, install Git LFS, then run `git lfs install --local` and `git lfs pull` from the repository root.

## Controls

| Input | Action |
| --- | --- |
| W A S D | Move |
| Mouse | Look around |
| Shift | Sprint or pull harder while hauling |
| C | Toggle crouch |
| Space | Dive |
| E | Pick up the Shield Breaker, grab or release the tow strap, or hold to detonate |
| Left mouse button | Fire the rifle, or hold to charge and fire the Shield Breaker |
| Esc | Pause and adjust graphics quality, brightness, volume, mouse sensitivity, radio text, or language |

When the main cannon charges, take cover behind rocks, wreckage, or landing craft. The lower-left HUD shows **In cover** when you are protected. If you die, you can retry from the latest checkpoint.

Stay crouched in the trench through the yellow flash and the shockwave. Follow the marker through the left gap and press **E** by the crate. Use **WASD** to walk slowly while aiming. Hold fire until each shot leaves the barrel. After three shield hits, your rifle returns automatically. Okimora marks the spot where you fired the last shot. Sprint past the outer amber ring before the counterstrike.

Graphics quality defaults to **Auto**, which raises the rendering resolution on high-density displays and lowers it when performance drops.

## Languages

The game supports English, Cantonese in Traditional Chinese, and Simplified Chinese. English is the default. Use the selector in the upper-right corner of the title or pause screen to switch languages. The interface, mission prompts, radio subtitles, and ending update immediately. The game remembers your choice between sessions.

The squad leader guides you in English from descent through the shield breaker fight. Command takes over for the final push. You can turn off **Radio subtitles** in the pause menu and still hear the calls.

The translations are stored side by side in [`src/game/i18n.ts`](src/game/i18n.ts).

## Testing

```bash
npm test                        # Full suite, about 11 minutes, requires Chrome
npx playwright test mechanics   # Gameplay mechanics only
npx playwright test mission     # Full mission, results in outputs/mission-run.json
```

Set `SB_HEADED=1` to run with a visible browser window. Use `SB_SIZE=1920x1080` and `SB_QUALITY=high` to set the mission test's resolution and graphics quality. Tests read game state through `?telemetry` and use keyboard and mouse events to play.

## Capturing video, screenshots, and comparisons

For a standalone capture, run `npm run build && npm run preview`, then run the capture commands in another terminal.

With `ALPHA_BRO_BROWSER_LAUNCHER` set, tests build automatically. For captures, run `npm run build` once. The scoped browser loads `dist/` directly and records the WebGL canvas with the game audio. Screenshots include the HUD.

```bash
node tools/capture.mjs video                 # Full mission recording with game audio
node tools/capture.mjs shots                 # Mission screenshots, including pause and defeat
node tools/capture.mjs extras                # Pause, defeat, six-port salvo, smoke, and a downed craft
node tools/compare.mjs /path/to/battle.mov   # Compare three models and energy bolts with the reference (requires ffmpeg)
```

## Project structure

- `src/game` handles mission progression, player controls, targeting, camera, UI, and localization.
- `src/world` handles terrain, cover collision, line of sight, and ground marks.
- `src/actors` contains soldiers, landing craft, Okimora, the handheld Shield Breaker, and the Stone Burner.
- `src/render` and `src/fx` handle rendering, fog, energy bolts, muzzle flashes and smoke, the shield, rain, and particles.
- `src/audio` spatializes the sampled effects and synthesizes the adaptive score.
- `tools/models` and `tools/textures` contain Python scripts for generating models and textures.

Ground, rock, and rusted metal materials are sourced under CC0. [Poly Haven](https://polyhaven.com)

The models and UI were created for this project. The effects came from seven original Seedance 2.5 soundtracks generated through Video Flow. The 32 English calls use voices generated with Sound and mixed with the radio effects. All clips load locally as lossless FLAC files. [Radio cue timings](src/audio/radio.ts) map each subtitle to its recording in `radio.flac`.
