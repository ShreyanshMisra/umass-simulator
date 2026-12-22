---
name: verify
description: Check a UMass Simulator change in the real game with Chrome. Use after changing anything players see, hear or do (world, landmarks, characters, HUD, map, Passport, movement, multiplayer), or when asked for screenshots or draw-call numbers. Not needed for docs, tests or comments.
---

# Verify a change in the game

Pick the smallest check that would catch the change being wrong. These need Google Chrome, or `CHROME_PATH` set to a Chromium executable.

| What changed | Check |
| --- | --- |
| Look of one place | `npm run dev`, open `/?loc=<place-id>&launch=1`, screenshot at 1280x720 and 390x844 |
| Look from a fixed camera | `/?debugCam=1&view=<name>`, names in `src/engine/debug-views.ts` |
| Light or time | add `&tod=golden`, `sunset` or `night` |
| Loading, draw calls, map travel | `npm run build`, then `npm run check:boot`. If `.env.local` sets `VITE_MP_URL`, start the relay first with `npm start --prefix server`, or it fails on connection errors |
| Travel, link sharing, graphics settings, multiplayer | `npm run check:browser`, which starts its own relay and writes to `browser-results/` |
| Speed | `npm run bench:route` with nothing else running, since other work on the GPU skews it |

## Driving the page

- Wait for `await window.__umass.ready` before a screenshot. Landmarks load after the first frame, so an earlier shot shows stand-ins. `window.__umass` exists only when the URL has `launch=1` or `debugCam=1`.
- `window.__umass.stats()` returns draw calls and triangles for the last frame.
- `/?perf=1` shows the profiler.
- Clear localStorage to see what a first-time player sees. A saved place, time or home dorm changes the starting view.

## Before calling it done

- The browser console has no errors.
- Nothing overlaps at 390x844 and the thumbstick corner is clear.
- For a real building, compare with a photo from the same angle and say which photo you used.
- Say what you could not check. Sound and real phones are the usual gaps.
