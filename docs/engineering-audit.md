# UMass Simulator engineering audit

December 2026 · Integrated with main at `68ac0f8`

## Design decisions

The original review found three ways for contributors to ship a broken map even when a builder passed its geometry tests. A separate regional list controlled construction. The map bake omitted two authored venues and discarded measured roof heights. Deep links duplicated map arrival rules. The fixes below make each dependency explicit and test it in isolation.

Keep the static browser client, offline world compiler, procedural landmarks and optional Node relay. A player can explore without a server. An artist can change a facade without fetching map data. Physics tests can run without WebGL. These are useful boundaries for the next contributor.

| Responsibility | Implementation | Contract |
| --- | --- | --- |
| World compilation | [Bake](../scripts/bake-world.ts), [survey](../scripts/roof-survey.ts), [open-air venues](../scripts/open-air-sites.ts) | The same inputs reproduce every committed map dataset. |
| Landmark construction | [Regional registry](../src/world/landmarks/regions.ts) | Each baked landmark has exactly one regional builder. Vite uses the same groups. |
| Movement | [Keyboard](../src/player/keyboard.ts), [transitions](../src/player/transitions.ts), [controller](../src/player/controller.ts) | Input requests actions. Dismount and teleport change state independently of DOM and audio. |
| Presentation | [Follow camera](../src/player/follow-camera.ts), [frame samples](../src/engine/frame-metrics.ts) | Camera damping stays separate from physics. The profiler distinguishes frame cadence, game update time and draw submission. |
| Travel | [Destinations](../src/world/destinations.ts), [arrival planning](../src/world/fast-travel.ts) | Map labels, the picker and public links use the same anchors and registered arrival rules. |
| Presence | [Broadcast](../server/broadcast.js), [client](../src/presence/client.ts) | The production tick can run against simulated sockets. Clients can rejoin after a relay interruption. |

The controller still coordinates special activities, collision, audio and avatar animation. Future changes should move one activity at a time behind explicit transitions and add replay coverage. The current [motion replay](../scripts/motion-replay.test.ts) exercises walking, landing, skating, dismount, bus exit and travel at 30, 60 and 120 Hz. The maximum endpoint spread was 0.128 m after four seconds, within the 0.25 m test threshold. The jump callback fired once at each rate. We kept the existing bounded variable step. A fixed simulation clock would need stronger evidence from longer or more sensitive traces.

## World data

The [dated OSM snapshot](../data/README.md) includes provenance and a SHA-256 checksum. `npm run bake:world -- --check` fails on differences without writing files. The verified outputs contain 1,333 background buildings, 3,671 roads and paths, 51 landmark anchors and 60 zones. The skate park and Rail Jam have dedicated pins and reserve ground for vegetation clearing.

[Roof measurements](../scripts/roof-measurements.json) preserve 1,153 surveyed heights by OSM ID and projected outline digest. An altered footprint falls back to the new estimate. A changed elevation datum requires a fresh survey pass because the digest covers geometry only. `npm run enrich:lidar` updates both the measurement file and canopy using uv and LiDAR inputs. The raw LiDAR pipeline was not rerun for this review.

## Player experience

The field map offers a grouped destination picker, an Unvisited filter spanning both sheets and Return to the previous stop. Only discoverable places count toward completion. Return rechecks the floor before travelling. If the player left a moving activity, a deck or an unsafe position, Return uses a named arrival and resets the activity. The history lasts for one game session.

Share Link previews the selected or nearest place and time. Its public URL contains only `loc` and `tod`. Invite Friend remains the explicit way to share a room. The map offers a reconnect action when multiplayer is offline.

## Measurements

These are local samples. Use the commands below to repeat them on the same hardware when comparing changes.

- **Trees.** Main already introduced a binary mesh format and early fetching. This change versions that format, shares immutable attributes and expands packed positions directly into a typed array. Scaling a mesh still gets private normals. On Node 20.11, the same ten meshes took 16.26 ms with main's geometry conversion and 2.95 ms with this conversion, median of 15 runs after three warmups including parsing. Process peak RSS was 151,504 and 127,872 KiB respectively, including the runtime. The file is 1,740,524 bytes, 784,956 gzipped. Run `npm run bench:trees`.
- **Graphics.** Auto mode measures intervals between active gameplay frames. It excludes the intro, hidden tabs and open menus. One slow 45-frame window triggers a reduction. Recovery requires four consecutive stable windows. Max DPR is 1.5 and shadow maps top out at 2048. Extreme retains denser foliage and higher surface detail.
- **Relay.** In a 64-player simulated room the 95th percentile was 0.24 ms per crowded tick, with 120 pose bytes per recipient. Dispersed players outside each other's visibility radius received zero pose bytes. `npm run bench:relay` excludes socket I/O and sports. At this cost the existing sort is reasonable. The Chrome test separately verifies two clients exchange poses before and after restarting the local relay.

### Chrome route

Run `npm run bench:route` for a production build, isolated relay and fresh browser context. This headless 1280 × 720 sample took 2,315 ms from navigation to detected movement, including automated title interaction. Each segment covers 90 active frames. The profiler recorded no long tasks during these segments.

| Stop | Median interval | p95 interval | p95 game update | p95 draw submission |
| --- | ---: | ---: | ---: | ---: |
| Campus Pond | 16.6 ms | 18.5 ms | 1.6 ms | 3.8 ms |
| Du Bois | 16.6 ms | 18.5 ms | 1.4 ms | 3.0 ms |
| Antonio's | 16.7 ms | 18.2 ms | 1.2 ms | 2.5 ms |

The separate boot check measured 74, 68, 39 and 104 draw calls at pond, library, downtown and aerial views. The play sample used 85 calls and 2,416,920 triangles. Thirty readback-synchronized renders averaged 8.51 ms with no GL errors.

### Remaining validation

Headless Chrome at phone dimensions exercises layout and emulated touch. Physical phone frame pacing, GPU memory, thermal throttling and production relay capacity remain unmeasured. On hardware, open `/?perf=1`, enter play, call `window.__umassFrames.reset()` before each segment and read `window.__umassFrames.summary()` afterward. The timing distributions cover up to 600 recent frames. Report device, viewport, power mode and quality alongside results. Avoid making elapsed-time thresholds a CI requirement across unrelated hardware.
