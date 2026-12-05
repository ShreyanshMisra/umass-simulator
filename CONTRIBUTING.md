# Contributing to UMass Simulator

Thanks for helping build the campus. The easiest way in is a landmark: pick a building, make it recognizable, open a PR. Read [AGENT_CONSTITUTION.md](AGENT_CONSTITUTION.md) first. It is short and it is the source of truth for the rules below.

## Setup

Node.js 20.11 or newer.

```sh
npm ci
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build
npm test           # unit tests, including every landmark's triangle budget
```

Multiplayer is optional. See [docs/presence.md](docs/presence.md) and [.env.example](.env.example).

## Build a landmark in 5 steps

Landmarks are small procedural builders in `src/world/landmarks/`. They are not imported models, so there are no assets to ship. [`antonios.ts`](src/world/landmarks/antonios.ts) is a good short example.

1. **Register the building.** Add a row to the landmark list in `scripts/buildings.ts`: `['my-building', 'Display Name', /^osm name regex$/]`. The regex matches the OSM name, and an optional fourth item pins specific footprint ids. Then run `npm run bake:world` to regenerate `public/world/zones.json` with its anchor and footprint.
2. **Write the builder.** Create `src/world/landmarks/my-building.ts` that default-exports a `LandmarkBuilder`: `(kit, site) => { ... }`. Work in the landmark's local frame (metres, +Y up, +X along the anchor's rotation, origin on the terrain). Use `site.footprints` to follow the real outline, `kit.prism`/`kit.poly` for solids, and the `facade` helpers in `downtown-kit.ts` for windows, awnings, and signs. Use the shared surfaces and decals from `kit.ts` instead of adding textures.
3. **Wire it up.** Add `'my-building': () => import('./my-building')` to `LANDMARK_MODULES` in `src/world/landmarks/index.ts`. It loads lazily when the player gets close.
4. **Check the numbers.** `npm test` builds every registered landmark and fails if it is over budget, off its site, or outside its reserved footprint. Then look at it: `npm run dev` and open `?debugCam=1&view=<name>`, or run `npm run snap:views` (needs `playwright-core` and Chrome). Compare against real photos.
5. **Open a PR.** Fill in the PR template. Include a desktop and a 390px mobile screenshot, and mention where the reference photos came from.

## Performance budgets

These are enforced by tests or `npm run check:boot`, so a PR that breaks them will not merge.

| Budget | Limit |
| :--- | :--- |
| Triangles per landmark | under 4,000 (McGuirk 5,500, Garber 3,500) |
| Draw calls per landmark | at most 2 (all landmarks share one atlas pair) |
| Draw calls in a play view | under 100 (target 60 to 90, hard stop at 115) |
| Pixel ratio | capped, never raise it |
| Repeated props | `InstancedMesh` |
| Static background buildings | merged by material and chunk |
| Geospatial data | baked offline into `public/world/`. **No** runtime OSM, Overpass, Mapbox, or elevation calls. |

Mobile is about 70% of traffic, so test on a phone-sized viewport and keep an eye on download size.

## UI rules (2000s indie web game)

The world looks modern and warm. The UI looks like a beloved niche 2003 to 2008 web game.

- Tahoma or Verdana at 11 to 13px for HUD text, and Georgia Bold for titles. No Inter, Geist, or any monospace font.
- Rectangular controls with 0 to 2px corners and a 1 to 2px bevel (light top-left, dark bottom-right). No pill shapes, frosted glass, neon gradients, or icon grids.
- UMass maroon `#881c1c`, aged cream `#f4ebd9`, and deep forest or charcoal.
- Prompts are 2 to 5 words: `[E] Drink Beer`, `[B] Ride Bike`. No em dashes in player-facing text.
- Keep 90% or more of the screen as pure world. At most 2 to 3 tiny HUD elements during play.
- **No chat, no nametags, no tutorials, no shops, no quest logs, and no new settings modals.** This is a peaceful fall walk, not an RPG.
- Touch devices get big targets (44px), respect `env(safe-area-inset-*)`, and keep the bottom-left clear for the thumbstick.

## Before you open a PR

- `npm run build` and `npm test` pass (CI runs both, plus a syntax check of `server/`).
- You checked it on a 390x844 mobile viewport.
- You did not commit raw downloads (`.cache/`) or copyrighted photos.

Questions or ideas that are not ready for a PR are welcome as issues, using the bug or landmark templates.
