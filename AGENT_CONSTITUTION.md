# UMass Simulator Agent Constitution

1. **Peaceful Autumn Exploration Game. Zero Bloat:**
   - This is a relaxing New England fall exploration game at UMass Amherst.
   - Do NOT add unrequested RPG stats, shops, chat boxes, tutorials, settings modals, or feature creep.

2. **Strict Performance Budget (Locked 60 FPS on MacBook Air / Integrated GPU):**
   - Keep total WebGL draw calls under 120 (target 60–90).
   - Use `InstancedMesh` for all trees, lampposts, fire-pit logs, bikes, and leaves.
   - Merge all static OSM background buildings by material/chunk (`BufferGeometryUtils.mergeGeometries`).
   - ZERO runtime geospatial API calls (no live Overpass/Mapbox/elevation fetches in the browser). All map/elevation data is pre-baked into static files at build time.
   - Cap `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))` and use a single directional sun shadow map (`2048x2048` tight player-following frustum).

3. **DO NOT CLOG THE SCREEN (90%+ Pure World):**
   - Maximum 2–3 tiny HUD elements visible during play (compact drunk meter ONLY when `drunk > 0`, minimal zone toast on entry, tiny bottom-right controls/record hint).
   - Never cover the viewport with opaque sidebars, persistent quest logs, or floating cards.

4. **Anti-Slop / Niche 2000s Web-Game UI Aesthetic (Mandatory):**
   - The 3D world looks modern, warm, and gorgeous. The UI, fonts, and overlays MUST look like a beloved niche 2000s indie/web game (2003–2008 Miniclip, early RuneScape, SimCity 4, early console menu energy).
   - Use proportional Tahoma or Verdana at 11–13px for HUD text, map labels, and controls. Use a bold collegiate serif such as Georgia Bold for the title. Exclude Inter, Instrument Serif, Geist, Plus Jakarta Sans, Space Grotesk, and all monospace fonts, including monospace fallbacks.
   - Draw rectangular controls with 0–2px corners and a 1–2px bevel, light on the top left and dark on the bottom right. Use UMass maroon (`#881c1c`), aged cream (`#f4ebd9`), and deep forest or charcoal. Avoid pill shapes on buttons, badges, prompts, and labels. Skip Tailwind `rounded-2xl`, frosted-glass cards, neon gradients, and Lucide icon grids.
   - Keep prompts to 2–5 words, such as `[E] Drink Beer` or `[B] Ride Bike`. Omit promotional welcome text. Use a line break for a location or secondary hint. Never use em dashes in player-facing copy.