# UMass Simulator

A peaceful, browser-based 3D exploration of UMass Amherst and Downtown Amherst in the fall.

### [Play Now: umasssimulator.com](https://www.umasssimulator.com/)

<img width="1280" height="720" alt="Campus Pond and Old Chapel" src="https://github.com/user-attachments/assets/1fdf8f86-ed3c-4793-a70e-06d97f1794ec" />

Not affiliated with or endorsed by UMass. Just a cool project.

## Features
- Explore UMass Amherst and downtown in the fall.
- Go to landmarks like the Du Bois Library, Old Chapel, Mullins Center, McGuirk Alumni Stadium, and more.
- You can walk, sprint, jump, swim, or hop on a bike to get around.
- The Campus Pond has bonfires along the shore, swimming, and pond hockey.
- Switch between Sam, Cale Makar, Cady Coleman, and Sam the Minuteman.
- Throw a football at McGuirk, skate and shoot pucks at the pond, or get lobster from UMass Dining. 
- Grab beer from the coolers around campus or from the bars. Don't drink too many or you black out.

## Finding your way

Open the map with **M** or the **Map** button. Choose a destination and press **Go**, filter by **Unvisited**, or **Return** to your previous stop. **Share Link** previews the selected place and time of day. Use **Invite Friend** for a multiplayer room.

## Controls

| Key | Action |
| :--- | :--- |
| `W A S D` / Arrows | Walk / Skate |
| `Shift` or double-tap `W` | Sprint |
| `Space` | Jump (twice for Cady's double jump) |
| `Mouse drag` | Look around |
| `B` | Mount / dismount bike |
| `V` | First / third-person view |
| `E` | Interact: drink beer, talk, grab food, sit, lights |
| `F` / `Right-click` | Hold and release to throw a football or shoot a puck |
| `1` `2` `3` | Bike bell, wave, cheers (PLAY mode) |
| `M` | Campus Map, Passport, fast travel via labels or All destinations + Go |
| `P` | Save a "Greetings from Amherst" postcard |
| `T` / `Q` / `N` | Time of day (Golden, Sunset, Night, or Amherst right now) / graphics quality / mute |
| `L` | Passport: class year, dorm and stamps |
| `K` | Swap bike and skateboard |
| `G` | Thank the PVTA driver while riding |
| `R` | 9:16 recording mode (hides the HUD) |
| `Esc` | Menu: character, graphics, controls |

**On phones:** drag on the left half to move (push far to sprint), drag on the right to look, pinch with two fingers to zoom the camera. Use the **Jump**, **Bike**, and action buttons at the bottom right, and **Map** and **Menu** at the top right.

## Run it locally

Requires Node.js 20.11 or newer.

```sh
git clone https://github.com/ShreyanshMisra/umass-simulator.git
cd umass-simulator
npm run setup  # installs the game and relay dependencies
npm run dev
```

Open the URL Vite prints. `npm run build` type-checks and builds the static site into `dist/`, `npm run preview` serves that build, and `npm run check` runs the same build, tests, and relay syntax checks as CI. Solo development needs only `npm ci` and `npm run dev`. The world files are checked in.

### Multiplayer relay and stats (optional)

[ PLAY ] needs the small relay in `server/`. Without it, the game still works and falls back to solo.

```sh
npm start --prefix server    # listens on :8787 (set PORT to change)
```

With `VITE_MP_URL=ws://localhost:8787` in `.env.local`, run `npm run dev`, open two windows, and press **[ PLAY ]** in both. The same server answers `GET /health` (online count) and `GET /stats` (visit stats; set `DATABASE_URL` to a Postgres database to persist them). Details are in [docs/presence.md](docs/presence.md), and every variable is in [.env.example](.env.example). `render.yaml` deploys the relay on Render. The static site deploys on Vercel.

## Contributing
Start by refining an existing landmark without downloading map data. See [CONTRIBUTING.md](CONTRIBUTING.md) for the 5-step landmark guide, the performance budgets, and the UI rules. Please also open an issue for bugs, requests, or ideas.

For the architecture, measurements, and proposed projects, see the [engineering audit](docs/engineering-audit.md).

Thank you to our contributors so far! [Shrey](https://x.com/shreyanshmisra6), [Sam McGrail](https://sammcgrail.com/), and [Sai Gattupalli](https://github.com/sai-educ).

## Inspiration
Huge shoutout to the people who sparked this whole wave of browser-based 3D campus sims. [@thijs](https://x.com/thijs) popularized bringing real-world places to life in browser simulators and [@matthewyuart](https://x.com/matthewyuart) created [Stanford Simulator](https://stanfordsimulator.com/) which kicked off the university simulator trend and inspired building one for UMass. There's a couple other popular ones floating around but I've really enjoyed [MIT Simulator](https://x.com/AydenSoderblom/status/2127856396805021737), [Berkeley Simulator](https://x.com/rikh1l/status/2127312116453687791), [Vanderbuilt Simulator](https://x.com/sefika_ozturk_/status/2127309992768508332), [UW Madison Simulator](https://x.com/caden_mcmann/status/2127500234121183513), [Harvard Simulator](https://x.com/dev1niscoool/status/2127886660948144376), and of course my life inspiration [Grand Theft Allston](https://gta7.sebland.com/). 

## Tech Stack
Three.js, TypeScript, Vite, OpenStreetMap, USGS 3DEP elevation data, and a tiny Node WebSocket relay.

## Feedback
- Open an issue to report bugs, request features, or share ideas.
- Open a PR if you'd like to contribute.

## License

Copyright © 2026 Shreyansh Misra. UMass Simulator is licensed under the GNU Affero General Public License v3.0 only (AGPL-3.0-only). If you run a modified version over a network, offer its corresponding source code to the users who interact with it. See [LICENSE](LICENSE).
