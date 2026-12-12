# The Rec Room on Pray Street

## Site check

**One building already occupies the pin.** At base commit `e1e00b4`, projecting the [Google Maps pin](https://www.google.com/maps/search/?api=1&query=42.3798536,-72.5186226) with `project(-72.5186226, 42.3798536)` gives simulator coordinates (663.38, 972.56). Testing that point with `contains` against every polygon in `public/world/buildings.json` returns only `way/217242563`. It is an unnamed `downtown_storefront` with a gabled roof tag and a measured height of 5.4 m. No landmark in `zones.json` claims it.

The footprint measures about 35.1 × 16.6 m. Its north edge runs from (648.6, 970.3) to (683.6, 973.2), facing Pray Street. The pin sits just inside that wall. Use the footprint center (665.4, 980.0) for the building and the front edge for the encounter. A first placement for the group is (666.3, 969.4), about 2.4 m out from the front midpoint. Confirm clearance on foot before fixing the offsets.

## 1. Replace the generic storefront

- Add `rec-room` / The Rec Room to `heroes` in `scripts/buildings.ts`. Include `way/217242563` in the fourth field so the bake reserves the unnamed building. Assert that exactly this footprint transfers to the landmark and the generic mesh disappears.
- Register a downtown builder in `src/world/landmarks/regions.ts`. Use the site polygon and terrain, with the ridge parallel to the long wall. Match the supplied street views with red brick, dark storefront glazing, white fascia, a low gray shingle roof and a small centered white gable with a maroon REC sign. Repeat the sign above the side entry and add its black canopy and railed ramp. Keep the front walk clear.
- Mark the entrances in `entrances.ts` and add venue discovery in `scripts/discovery-zones.ts`. Update destination search, map labels, and applicable stats lists including `server/zone-ids.json`. Check that “Rec Room” and “The Rec Room” both lead to a walkable arrival outside.
- Run `npm run bake:world` and inspect the generated diff. Check collision, sign visibility, and terrain seams from both street-view angles before adding the cast.

## 2. Stage one group conversation

Use `src/world/npcs.ts` for placement and a shared poseable rig based on `src/player/avatar.ts` for all three friends. Keep the existing player appearance. Place the friends in a loose arc beside the front doors. Give them offset idle motions, eye contact and a small wave as each speaks.

| Friend | Standing height | Visual cues from the descriptions and photos |
| --- | --- | --- |
| Shrey | 5′9″ / 1.75 m | Light brown skin, black hair, dark rectangular glasses, navy rugby shirt with a white collar |
| Ben | 5′11″ / 1.80 m | White skin, wavy brown hair, short beard and mustache, dark tee |
| Nate | 6′6″ / 1.98 m | White skin, bald head, thin glasses, full trimmed beard, blue tee |

Offer one **Talk** prompt near any friend while on foot. Use the existing interaction key and a touch button. Show the speaker’s name with each caption. Proposed script:

> **Shrey** — Hey, I’m Shrey! We’ve got room for one more.
>
> **Ben** — Hey, I’m Ben. You ever done a shot ski?
>
> **Nate** — Hi, I’m Nate! Wanna hit the shot ski with us?

Offer **I’m in** and **No thanks**. Declining gets a friendly “See you around!” and immediately returns control. On acceptance, Ben says **“I hope you like Jäger”** before the camera moves. Prevent repeated inputs from starting a second sequence. Re-arm the prompt after the player leaves and returns.

## 3. Choreograph the four-person shot

Use one rigid ski with a curled tip, mint and coral graphics, and four red cups with white rims in black mounts. Define cup rims and grip points in ski-local coordinates. Drive the ski, character poses, camera, and sound from one elapsed-time clock.

| Time after Ben’s line | Action and sound |
| --- | --- |
| 0–1.2 s | Ease into a front three-quarter view from the lot. Shrey, the player, Ben and Nate line up under the sign. Each takes a grip beside their cup. Play a light tap as hands settle. |
| 1.2–2.5 s | Raise the ski from waist height. Nate flexes his knees more deeply than Ben. Adjust each stance to bring all four mouths to a common height with feet planted. |
| 2.5–3.6 s | Roll the ski around the line through the four rims. Heads tip back together and elbows follow the grips. Play a short synchronized gulp at peak tilt. |
| 3.6–5.0 s | Lower the ski, straighten up and exchange grins. Add a soft cup rattle and a quick cheer. Ease the camera back and resume play. |

Solve shoulders and elbows toward the moving grips, with head and torso targets tied to the rims. Check contact in slow motion for every playable avatar. Keep all four faces and cups in frame on narrow screens. Route cues through `src/audio/index.ts` and honor mute. Use one cleanup path for completion, skip, respawn, and scene unload that cancels pending cues, removes the prop, restores camera and inputs, and resets poses.

## 4. Verify before merging

- Test the pin, footprint reservation, venue discovery, safe arrival, and unobstructed approach. Verify the sign at street distance and check the ramp and doorway up close.
- Test the dialogue order, exact Jäger line, decline, repeated taps, interruption, and replay. Declining must never start the animation or audio.
- Inspect all four grips and rim contacts at 30 and 60 fps. Check keyboard and touch, muted playback, camera restoration and nearby traffic. Confirm other bar interactions still work.
- Run `npm run check` and `npm run check:browser`. Capture front and side views plus a full acceptance clip with audio for review.

The local encounter counts as four beers once the group takes the shot. Apply the regular beer effects when the camera returns, including after a late skip. Declining or skipping before the gulp has no effect. Carried beers stay in inventory.
