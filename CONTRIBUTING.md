# Contributing to UMass Simulator

Thanks for helping build the campus. The easiest way in is a landmark: pick a building, make it recognizable, open a PR. Read [AGENT_CONSTITUTION.md](AGENT_CONSTITUTION.md) first. It is short and it is the source of truth for the rules below.

## Setup

Use Node.js 20.11 or newer. From the repository root run

```sh
npm run setup           # clean install from both lockfiles
npm run dev             # open the URL Vite prints
npm run test:landmarks  # fast feedback on geometry and playability
npm run check           # same build, tests and relay syntax checks as CI
```

The full suite starts a temporary local HTTP relay on an available port. It uses temporary stats files and disables the database. For solo development or landmark tests alone, `npm ci` is enough. See [multiplayer setup](docs/presence.md) and [.env.example](.env.example) for live play.

**First contribution** — Pick an existing builder such as [Antonio's](src/world/landmarks/antonios.ts), open `/?loc=antonios`, choose Explore and inspect your change. The checked-in world is enough. Skip the map bake and registry edits when the footprint stays the same.

## Build a landmark in 5 steps

1. **Locate the building.** For a new OSM site add `['my-building', 'Display Name', /^osm name regex$/]` to `heroes` in [buildings.ts](scripts/buildings.ts). An optional fourth entry pins footprint IDs. Run `npm run bake:world -- --dry-run` against the [pinned snapshot](data/README.md). Review which datasets would change before running `npm run bake:world`. A newly reserved building must also leave the background layer. Review the diff for unrelated changes. See [data provenance](docs/engineering-audit.md#world-data) for custom sites and roof heights.
2. **Write the builder.** Create `src/world/landmarks/my-building.ts` that default-exports a `LandmarkBuilder`: `(kit, site) => { ... }`. Work in the landmark's local frame (metres, +Y up, +X along the anchor's rotation, origin on the terrain). Use `site.footprints` to follow the real outline, `kit.prism`/`kit.poly` for solids, and the `facade` helpers in `downtown-kit.ts` for windows, awnings, and signs. Use the shared surfaces and decals from `kit.ts` instead of adding textures.
3. **Wire it up.** Add `'my-building': () => import('./my-building')` to one region in [regions.ts](src/world/landmarks/regions.ts). Use the site ID as the filename. The core region loads first, then the other regions load concurrently.
4. **Check the numbers.** `npm test` builds every registered landmark and fails if it is over budget, off its site, or outside its reserved footprint. Then run `npm run dev` and open `/?loc=my-building` or a preset like `/?debugCam=1&view=pond_chapel`, or run `npm run snap:views` (needs `playwright-core` and Chrome). Compare against real photos.
5. **Open a PR.** Fill in the PR template. Include a desktop and a 390px mobile screenshot, and mention where the reference photos came from.

## Review a change in Chrome

Run `npm run check:browser` with Chrome installed, or set `CHROME_PATH` to your Chromium executable. The command builds in a temporary directory and starts a local relay with disposable stats. It verifies travel, link sharing, graphics changes during a delayed tree download and two-client reconnect. Site screenshots at 1280 × 720 and 390 × 844 go in `browser-results/`. The `browser-review` PR label or a manual run of the CI workflow enables screenshot artifacts. Use `npm run bench:route` and `npm run bench:relay` separately for performance measurements.

## Performance budgets

CI checks the landmark geometry. Run `npm run build` followed by `npm run check:boot` separately for Chrome, WebGL, map travel, and draw-call checks. Install Chrome or set `CHROME_PATH` to a Chromium executable. If the build includes `VITE_MP_URL`, have the relay running during this check. For local multiplayer, start it with `npm start --prefix server`. Use `npm run bench:trees` for a CPU-only geometry benchmark.

| Budget | Limit |
| :--- | :--- |
| Triangles per landmark | under 4,000 (McGuirk 5,500, Garber 3,500, Rail Jam 7,000) |
| Draw calls per landmark | at most 2 (all landmarks share one atlas pair) |
| Draw calls in a play view | under 100 in play, under 115 for each fixed debug view |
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

- `npm run check` passes.
- You checked it on a 390x844 mobile viewport.
- You did not commit raw downloads (`.cache/`) or copyrighted photos.

Questions or ideas that are not ready for a PR are welcome as issues, using the bug or landmark templates.