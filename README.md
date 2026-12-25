# The Tales of Sir Bleedsalot

A browser game: a medieval knight against escalating waves of angry peasants. Grim world, dry jokes.

This is **Milestone 1 (playable core)** of the brief plus its first three boss knights: one arena, one polished moveset (one-handed weapon and shield), soft targeting and lock-on, three peasant types, eleven waves across three tales, a boss at the end of each tale, HUD, saving. Between waves the Smithy offers a rhythm game that improves the sword. The armoury, repairs and the rest come in later milestones.

## Run, test, build

Needs Node 20 or newer.

```bash
npm install
npm run dev        # play at http://localhost:5173
npm test           # unit tests (damage, limb loss, wave generation, targeting, a full bot run)
npm run build      # typecheck, then a static site in dist/
npm run preview    # serve dist/ locally
```

`dist/` is a plain static folder with relative paths, so it can be hosted anywhere.

## Deploy

`.github/workflows/pages.yml` tests, builds and publishes to GitHub Pages on every push to the default branch.

One-time setup: in the repository's **Settings > Pages**, set **Source** to **GitHub Actions**. On the free plan, Pages needs the repository to be public.

For Netlify or similar: build command `npm run build`, publish directory `dist`.

## Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move / look | WASD / mouse or arrow keys | Left stick / right stick |
| Light attack | Left click | R1 |
| Heavy attack (hold to charge) | Right click | R2 |
| Block (tap just before a hit to parry) | Q, Ctrl or mouse side button | L1 |
| Dodge | Space | Circle |
| Shield bash | E | Square |
| Shield charge (one bar of Wrath) | R | Triangle |
| Finisher | F | Cross |
| Sprint | Shift | L3 |
| Lock on (flick, or tap left or right arrow, to switch target) | Tab | R3 |
| Pause | Esc or P | Start |
| Debug panel | ` (backquote) | |

Combos: light-light-light, light-light-heavy (sweep), light-heavy (armour-breaker), sprint + light, dodge then light, parry then light (riposte).

To fight a boss without playing up to him, pick him under **Duel a knight** on the title screen, or add `?boss=1`, `2` or `3` to the URL. Duels do not change your saved wave.

### At the forge

After every wave that has another behind it, **To the forge** opens the Smithy. Billets ride down a chute in time with a tune. Strike each one as it reaches the anvil, the way its mark points.

| | Blue, eight-sided | Orange, square |
| --- | --- | --- |
| Mouse | swing through it along the mark | the same |
| Keyboard | W A S D | arrow keys |
| Gamepad | left stick or D-pad | right stick or face buttons |

Better timing means better work. Work fills five forge levels, and each level is a choice of more damage, faster swings or heavier blows. Every heat also leaves a fresh edge: extra damage in the next fight only. Add `?forge=4` to the URL to go straight there as if wave 4 had just been won.

The debug panel can skip to a wave, win it and go to the forge, add gold, toggle invincibility, show hitboxes and targeting scores, spawn peasants (including a crowd of 40 for performance checks), swap between the mail and plate kits, and run an autoplay bot.

## Engine choice

Three.js, TypeScript, Vite and Rapier, as the brief suggested. The brief requires the simulation to be separate from rendering, so the engine only has to be a renderer. Three.js is the lighter option with good glTF, KTX2 and meshopt support; Babylon's built-in GUI, physics and scene tooling would sit on the wrong side of that split.

## How the code is laid out

```
src/
  sim/      Fixed-tick (60 Hz) simulation. No three.js, no DOM. Deterministic for a seed and a command stream.
    world.ts      fighters, combat resolution, waves, tokens, morale
    damage.ts     pure damage and limb-loss rules
    targeting.ts  soft-target scoring and stickiness
    ai.ts         peasant brain; outputs Commands
    bossai.ts     boss knight brain; outputs Commands
    waves.ts      deterministic wave generation
    forge.ts      what forging does to a weapon; the rhythm game's billets, timing and scoring
  data/     Everything tunable: moves, gear, peasants, bosses, waves, names, barks, tuning numbers
  input/    Devices -> actions -> Command. The only place keys and buttons are read
  render/   Scene, camera, gore, post-processing, and the characters:
    assets.ts     loads the model library (GLB) and its data
    folk.ts       who wears what: rolls a peasant from a seed; the knight's kits
    figure.ts     merges one person's garments into a few skinned meshes; cuts limbs and armour away
    arena.ts      light, sky and fog; puts the battlefield together from scenery/
    scenery/      kit (building parts), textures, ground, square, village, weather
    materials.ts  blood and mud on every surface
    quality.ts    what each quality preset turns on, and the guess at which to use
    governor.ts   trades resolution for frame rate while you play
    clips.ts      animation clips, sampled and blended
    rig.ts        turns a fighter's sim state into a pose, clip by clip
    ragdoll.ts    falling bodies
    smithy.ts     the forge: its room, billets, hammers and sparks
  ui/       DOM overlay: title, HUD, barks, panels, debug
  audio/    Web Audio effects and placeholder music
  save/     localStorage
tests/      Vitest unit tests for the sim, and checks that the data only names models that exist
scripts/    build-assets.mjs: packs the raw Blender exports into public/models/
public/models/  The packed models and animations the game loads
public/music/   Drop-in folder for real music tracks
```

Every fighter, player or peasant, is driven by a `Command` (`src/sim/types.ts`): a move vector, a button bitmask, an aim yaw and a lock target. The local player, the AI and a future network peer all produce the same structure. Boss knights use it too.

## How to add things

**A weapon.** Add an entry to `WEAPONS` in `src/data/gear.ts` (damage, type, reach, weight, `model`). `model` is the name of a node in `public/models/farm_tools.glb` (or `ArmingSword` / `HeaterShield`, which have files of their own); a new look means adding it to the Blender export and running the asset script below. Give it to a peasant by listing its id in that peasant's `weapons`.

**A peasant type.**
1. Add a `FighterDef` to `src/data/peasants.ts` (health, speed, morale, token cost, preferred range, `moveset`, `weapons`, `look`, and `builds` to limit which of the five bodies it can have).
2. If it attacks differently, add a moveset to `src/data/moves.ts`. The clip each attack plays is chosen in `src/render/rig.ts` (`MOVE_CLIP` for the knight, `TOOL_ATTACK` for peasants). Clips are retimed so that the blow lands on the sim's active frames, so tuning a move never needs new animation.
3. If it looks different, change what `rollPerson` in `src/render/folk.ts` can pick for that `look`.
4. If it behaves differently (not just circle, wait for a token, attack), add the behaviour to `think` in `src/sim/ai.ts`.
5. Put it in a wave in `src/data/waves.ts`.

**New or changed models.** Export them from Blender as before, then run

```bash
node scripts/build-assets.mjs <folder with the raw GLB and JSON exports>
```

It writes `public/models/` (about 25 MB in, 13 MB out). Positions stay full precision on purpose: garments are fitted to bodies through each body's own bind pose, which quantised positions would break.

**A wave.** Add a `WaveDef` to `src/data/waves.ts`: title, announcer line, groups of peasants, how many may attack at once, and how fast they arrive.

**Scenery.** `src/render/scenery/square.ts` holds what is inside the palisade, `village.ts` what is beyond it. Add pieces with the `Kit` helpers (`beam`, `log`, `box`, `slab`, `rock`); every piece of one material is merged into one mesh, so more pieces do not mean more draw calls. Anything solid that fighters could walk into also needs an entry in `World.obstacles` and `CAM_BLOCKERS` (`src/render/renderer.ts`); `tests/scenery.test.ts` fails if something tall stands in open ground.

**A forge tune.** Add a `SongDef` to `SONGS` in `src/data/forge.ts`: a tempo, four-bar phrases of eighth notes and the order they come in. The band's parts and the billets are worked out from the tune, and there is one tune per tale. Timing windows, grades, level costs and what each upgrade does are in the same file.

**Jokes.** Names, barks, death lines and finisher captions are all in `src/data/text.ts` and `src/data/moves.ts`.

**A boss knight.**
1. Add a `FighterDef` with a `boss` block to `src/data/bosses.ts`: name card, attack patterns (which button opens, what follows, at what range, how often), guard and dodge chances, the trick, and barks.
2. Give him a kit in `KITS` and a moveset in `src/data/moves.ts`. Each boss move names a knight clip in `MOVE_CLIP` (`src/render/rig.ts`).
3. Dress him in `BOSS_LOOK` (`src/render/folk.ts`). Any piece in `knight.glb`, `peasants.glb` or `bosses.glb` can be worn. List which meshes go when a piece breaks in `BREAKS`.
4. Put him in `src/data/waves.ts` with `duel(...)`. The title screen, debug panel and `?boss=` pick him up from there.
5. The tricks are `stubborn` (loses a limb instead of dying), `yield` (false surrender) and `eat` (heals unless hit). A new one needs a case in `stepAct` in `src/sim/world.ts` and in `thinkBoss` in `src/sim/bossai.ts`.

**Music.** Put audio files in `public/music/` and list them in `public/music/tracks.json`:

```json
{ "menu": ["court.ogg"], "fight": ["bard1.ogg", "bard2.ogg"] }
```

While the lists are empty, synthesised placeholder loops play. The forge always plays its own tune, because the billets follow it.

## Decisions

Calls made where the brief was silent or contradicted itself.

- **Milestone 1 scope follows section 5, not the shorter list in section 10.** Dodge, parry and riposte, the full combo table, shield bash, the Wrath meter with the shield-charge special, finishers, input buffering, cancel windows, hit-stop and basic morale are all in, because they are what makes the moveset feel right. Bloodrage is not; it is the first thing to build in Milestone 2.
- **Three tales, each ending in its knight.** Tale 1 is four waves (the elite foreman leads the fourth) and Sir Vival. Tales 2 and 3 are two waves each and then Sir Render and Sir Loin of Beef, because the peasants those tales are meant to have do not exist yet.
- **A boss is broken, not knocked down.** Emptying his poise staggers him once and opens a finisher that takes a fifth of his health; after that he cannot be broken again for eight seconds. Without that he could be finished over and over.
- **Nobody can act during a boss's entrance**, and lock-on takes hold when it ends.
- **A red glint means the blow goes through a guard**, so dodge it.
- **Surfaces are painted by the graphics card at start-up.** Mud, cobbles, timber, stone, plaster, thatch and shingles are small shaders in `src/render/scenery/textures.ts`, so the battlefield adds nothing to the download. Rain, smoke, flames, sparks, ash and crows are also moved entirely on the graphics card.
- **Four fire lights, shared.** They move to whichever fires are nearest the camera, so more fires can burn without more lights.
- **WebGL 2 renderer for now.** Three's WebGPU renderer needs a different material and post-processing stack. It is deferred to Milestone 4 so it does not hold up combat feel.
- **Characters come from Blender.** The knight, peasants, tools and 50 animation clips were modelled for this game in Blender and share one 31-bone skeleton. They replace the earlier characters that were sculpted in code. Each person is assembled from separate garments and merged into a few meshes when they spawn, so a crowd stays affordable; peasants further off use a lighter version. No third-party art, audio or model assets are used, so there are no asset licences to list. Fonts are Pirata One and IM Fell English (SIL Open Font Licence), bundled through Fontsource.
- **The simulation leads, the animation follows.** Clips are stretched so that wind-up, blow and recovery match `src/data/moves.ts`. Hits never depend on the animation.
- **Lost limbs and broken armour are the real pieces.** The limb that is cut off is the same mesh, with whatever sleeve or plate was on it, and the wound is a modelled stump. Broken armour shows the clothing under it. Deaths are Rapier ragdolls started from the pose at the moment of death.
- **If the browser refuses to capture the mouse** (some embedded pages do), the camera follows ordinary mouse movement instead.
- **Model gallery.** Add `?gallery=all` to the URL (or `knight`, `plate`, `mob`, `farmhand`, `woodcutter`, `foreman`, `bosses`, `sirVival`, `sirRender`, `sirLoin`) to inspect models without a fight. Options: `rot` (degrees), `dist`, `h` (look height), `n`, `blood` (0 to 1), `break` (armour piece ids), `spin=1`, `kill=1` (drop everyone as ragdolls), `sever=armR,legL` (with `kill`).
- **Rapier drives only cosmetic physics** (severed limbs, heads, dropped weapons, ragdolls). Hits use the sim's own deterministic arc-and-reach test on a 2D plane, so the same commands always give the same fight, which future PvP needs.
- **Hit-stop lives in the simulation** (as frozen ticks) so it stays deterministic.
- **Only cuts sever limbs.** Blunt and pierce damage the limb and the health bar but leave it attached.
- **The knight's limbs can be lost too.** Losing the sword arm drops the sword; losing a leg leaves him fighting from his knees. Limbs are sewn back on between waves, and armour is patched to 40%.
- **The Smithy is a rhythm game, and skill is its currency.** The brief buys upgrades with blacksmith points. Here the quality of the forging pays instead: five levels per weapon as in the brief, but no second purse. The brief's durability upgrade became "Stiffen the spine" (stagger and armour damage), because weapons do not wear out yet.
- **A bad heat is a small gain, never a loss**, and there is one finished heat per wave. Leaving halfway wastes the heat but not the visit.
- **The fresh edge lasts until the next victory**, so it survives a retry. The last wave has no forge, because nothing follows it.
- **"Start again" starts with a plain sword**, as it does with an empty purse. The old sword stays saved until the new run's first wave is behind you. Duels use the saved sword.
- **The sound card keeps the forge's time.** Billets, strikes and music are all placed by the audio clock, less its reported delay. Strikes are judged at the moment of the key press or mouse movement, not at the next frame.
- **One mouse can play every billet.** Pairs always lie along one swing, and the two hands differ by shape as well as colour.
- **Health is restored between waves.** Until the Smithy does repairs, this keeps Milestone 1 fair. Armour damage carries over.
- **The arrow keys turn the camera**, rather than doubling WASD, because many laptops ignore the trackpad while a key is held. No web page can switch that off.
- **Block has a second binding** (Ctrl and the mouse side button) because Q shares a finger with A.
- **Gamepad lock-on fires on release of R3**, so L3 + R3 stays free for Bloodrage.
- **Farmhands cost half an attack token**, which is how "gangs up" is implemented.
- **Quality presets are Low, Medium and High** (`src/render/quality.ts`). Auto picks by the graphics card's name: High for a separate card or Apple silicon, Medium for built-in graphics, Low for very old ones. Low drops shadows and post-processing.
- **The frame rate looks after itself.** `src/render/governor.ts` times real frames during a fight. If they are slow it lowers the resolution in steps (then halves how often shadows are redrawn, then drops bloom), and it sharpens again when there is room. The HUD is ordinary page text, so it stays sharp. Where it settled is remembered for the next visit. If fewer pixels do not help, it gives the picture back. `?fixed=1` turns it off for measuring.
- **Shaders are compiled behind the loading screen** (`warmUp` in `src/render/renderer.ts`). Anything new with its own material should be drawn there too, or the first sight of it will be a hitch. Materials that come and go (glints) are pooled, because disposing the last one throws its shader away.
- **The plate kit exists only in the debug panel**, to show the weight trade-off (slower, less stamina, no dodge, tougher) before the armoury exists.
- **All sound is synthesised** with Web Audio. Each effect is one small function to replace with a sample player later.

## Milestone 1: status

**Done**

- Fixed-tick deterministic simulation, separate from rendering and input, driven by serialisable commands.
- One-handed + shield moveset: three-hit chain, charged heavy, sweep, armour-breaker, running attack, dodge attack, parry and riposte, shield bash, shield charge, finishers with slow camera and caption.
- Feel systems: 0.25 s input buffer, cancel windows, attack magnetism, cleave, poise, hit-stop scaled by weapon weight, camera shake, blade trails.
- Soft targeting with scoring, stickiness and the attacker-first rule; hard lock-on with flick switching and auto-switch on kill; debug overlay of scores.
- Damage by type against armour per body zone; armour wear and breakage; limb loss for everyone.
- Three peasant types with distinct behaviour, attack tokens, telegraphed attacks, names, barks, morale and fleeing.
- Three boss knights (from Milestone 3): own armour, faces, weapons and movesets, one trick each, entrance with name card, health bar, title-screen duels.
- Eleven data-driven waves, rewards summary, retry on death with the kit from the wave start.
- Arena, weather, fires, gore (sprays, pooling decals, severed limbs with physics, blood building up on clothes and armour), gore level setting.
- HUD with paper doll, off-screen threat markers, target plate, combo counter; title, pause and settings screens; saving.
- Blender characters: knight in mail or plate, five peasant bodies with mixed clothes, heads and tools, authored animation, limbs and armour that come off.
- Debug panel and unit tests.

**Rough**

- Boss difficulty was set with a scripted player only: a careful one beat Sir Vival and Sir Render most of the time and Sir Loin a little over half. The brief's boss rewards (named items and traits) wait for the armoury.
- Feel has only been checked by automated runs and screenshots in a headless browser. That includes real key and mouse input, dying and retrying, and finishing wave 5, but no person has played this version yet. The targeting acceptance test (9 in 10 intended hits in a crowd of 20+) and the frame-rate target need a human on real hardware.
- The forge has been played only by scripts, with keys and with a mouse path. How hard it feels, whether the timing windows are fair, and how the upgrades change the balance of later waves all need a person. Gamepad and touch at the forge are untested.
- Sound is still synthesised placeholder. Cloth has no motion of its own.
- Ragdolls do not collide with other corpses (only with the ground, the square's furniture and loose limbs), so bodies can overlap in a pile.
- The knight has no roll animation for a light kit; no light kit exists yet, so nothing uses it.
- The frame rate on a real graphics card has not been measured. With 30 peasants on screen it draws about 230 to 350 calls and up to 1.2 million triangles, shadows included; the scenery is about 136,000 of those, plus the shadows of the square. If it is slow, turn on **Show the frame rate** in Settings, which also names the graphics card in use, and try Medium or Low quality.
- The models add 13 MB to the first load.
- Rapier is the largest piece of code (1.7 MB gzipped). It now loads after the title screen; until it arrives, severed limbs vanish instead of flying and corpses fall by animation.

**Suggested balance tweaks to try first**

- Parry window (`combat.parryWindow`, 0.2 s) is generous; try 0.15 s once it has been played.
- Woodcutter charge damage is the main threat to a mail kit; if wave 3 spikes, lower `fellingAxe.damage` from 22 to 19.
- Morale shocks may empty wave 1 too quickly after a couple of dismemberments; lower `ai.moraleSever` from 0.4 to 0.3 if peasants flee too readily.
- Wrath gain may be fast enough for a shield charge every few seconds in big waves; lower `wrath.hit` from 4 to 3.
- Blood builds up on an attacker at 0.025 per hit (`src/sim/world.ts`), lowered from 0.04 because the surcoat was solid red by wave 2.
