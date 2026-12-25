# UMass Simulator

Read `AGENT_CONSTITUTION.md` before changing how the game looks or plays.

## Working here

- Do what was asked. If you notice other work worth doing, list it at the end and leave it alone, because extra features are how a small game gets cluttered.
- While working, run the tests for what you touched, such as `node --import tsx --test scripts/passport.test.ts`. Run `npm run check` once at the end. It is the same command CI runs.
- Tests cannot see the game. When a change affects what players see or do, use the `verify` skill (`.claude/skills/verify/SKILL.md`).
- For a new or changed landmark, follow "Build a landmark in 5 steps" in `CONTRIBUTING.md`.

## What the code does not tell you

- About 70% of players are on phones, so download size and the 390x844 layout matter as much as desktop.
- Players' passports, class year and dorm exist only in their browser, under `umass-*` localStorage keys. When a saved format changes, migrate the old one, because nobody can restore a lost passport.
- The files in `public/world/` are baked output, so change their inputs, not the files. `npm run bake:world` makes `buildings.json`, `roads-paths.json` and `zones.json`, and `npm run check` fails when those three are out of date. The heightmap and surroundings come from `npm run upgrade:dem` and `tree-canopy.json` from `npm run enrich:lidar`. Tests check those for bad values, but not for being out of date.
- The site deploys to Vercel and the relay in `server/` deploys to Render, so they never update at the same moment. Keep each one working with the previous version of the other.
- `.gitignore` skips new Markdown files and images, because private notes and copyrighted photos live in this folder. A file meant for the repo needs its own `!` line there, except Markdown in `.claude/skills/` and `.github/`.
- The three friends outside the Rec Room set the quality bar for characters. Build new people with `src/world/people.ts` and compare them side by side.
