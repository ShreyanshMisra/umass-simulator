# UMass Simulator Agent Constitution

This file is the source of truth for what the game is and how it looks. Budgets and the landmark guide are in [CONTRIBUTING.md](CONTRIBUTING.md).

## 1. A peaceful fall walk

UMass alumni come here to wander campus and feel nostalgic. It is not an RPG. Leave out stats, shops, quest logs, chat, nametags, tutorials and new settings modals unless they were asked for.

## 2. Smooth on a MacBook Air and a phone

- The target is 60 fps on integrated graphics. The limits are in the [budget table](CONTRIBUTING.md#performance-budgets).
- Use `InstancedMesh` for anything repeated, and merge static background buildings by material and chunk, because draw calls are what run out first.
- Bake all map and elevation data at build time. The browser makes no Overpass, Mapbox or elevation requests, so the game works without anyone else's server.
- Keep the pixel ratio cap at 1.5 and one sun shadow map of at most 2048 x 2048 that follows the player.

## 3. Mostly world, very little screen furniture

- At least 90% of the view is the world during play, with at most 2 to 3 tiny HUD elements. The drunk meter shows only when `drunk > 0`.
- No opaque sidebars, persistent lists or floating cards over the view.
- Touch targets are at least 44px and respect `env(safe-area-inset-*)`. Keep the bottom left clear for the thumbstick.

## 4. The UI is a 2003 to 2008 web game

The world looks modern and warm. The UI looks like a beloved niche web game of that era: Miniclip, early RuneScape, SimCity 4. That contrast is where the nostalgia comes from, so a modern default look is wrong here even when it is well made.

- **Type:** Tahoma or Verdana at 11 to 13px for HUD text, map labels and controls. Georgia Bold for titles. No modern web fonts such as Inter or Geist, and no monospace, including as a fallback.
- **Shape:** rectangles with 0 to 2px corners and a 1 to 2px bevel, light on the top left and dark on the bottom right. No pills, frosted glass, neon gradients or icon grids.
- **Color:** UMass maroon `#881c1c`, aged cream `#f4ebd9`, and deep forest or charcoal.
- **Words:** prompts are 2 to 5 words, such as `[E] Drink Beer`. Put a location or second hint on its own line. No promotional welcome text and no em dashes in anything players read.
