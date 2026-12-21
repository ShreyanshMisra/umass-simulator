# Silent multiplayer

Use Node 20.11 or later. From the repository root, start the relay in one terminal.

```sh
npm ci --prefix server
npm start --prefix server
```

In a second terminal, run the game with the relay URL.

```sh
npm ci
VITE_MP_URL=ws://localhost:8787 npm run build
npm run preview
```

Open two windows, choose **[ PLAY ]** in both, and walk apart or press B to ride. Choose **[ EXPLORE ]** in a third window for a solo session. In the built game the title and solo path open zero WebSockets and skip the presence module and its graphics resources. Use preview for socket-count checks. The Vite development server adds its own hot-reload connection.

## Deployment

Run the relay from this checkout with `PORT` set to the listening port (default 8787). For an HTTPS site, terminate TLS at a proxy that forwards WebSocket upgrades. Set `VITE_MP_URL` to its public `wss://` URL **when building the static site**. All clients that should share a campus must connect to the same relay process. An unset URL, rejected connection, or disconnect leaves the player exploring locally. A dropped connection retries by itself with a growing delay, and the map shows **Reconnect** to try at once.

## Rooms

An invite link carries `?room=`, a name of 3 to 24 letters, digits or hyphens. The relay closes a connection that asks for any other name. Players without a room share public campuses that fill in turn.

## Limits

The relay holds up to 64 connections in memory. Every 80 ms it selects each viewer’s nearest 12 peers within 120 horizontal metres. Each uplink pose uses nine bytes (three signed 16-bit decimetre coordinates, one byte each for heading, animation phase, and ride and appearance). Downlink records add one ephemeral routing byte. Each snapshot replaces the previous visible set. A disconnected or stale peer disappears. The renderer interpolates short movements and snaps on fast travel.

The first nearby peer allocates shared instanced geometry. Body parts use one draw call and bike wheels add one when visible. Distance and peer caps apply before drawing. Run `npm run build && npm run check:boot` to check the campus rendering budget.
