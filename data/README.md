# Amherst map input

The offline world compiler uses `osm-2026-12-02.json.gz`, a snapshot of the project query in [fetch-osm.ts](../scripts/fetch-osm.ts) dated 2026-12-02 18:46:33 UTC. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The snapshot and derived map database are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [attribution](../public/world/attribution.txt) for the other layers.

SHA-256 of the uncompressed JSON is `483e0b5798095b8f591d6cf20966b0fad2b81f900f9a446cc1f057c0daaeee17`. The bake verifies it before parsing. For a proposed refresh, run `npm run fetch:osm -- --refresh` and `npm run bake:world -- --from-cache --dry-run`. Review changes before updating the dated snapshot, hash and baked outputs together. Exclude contributor account metadata from snapshots.
