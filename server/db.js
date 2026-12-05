// Postgres snapshot store for the stats totals (Neon or any Postgres).
// One row holds the whole stats JSON. A rolling backup row guards against a bad write.
const BACKUP_EVERY_MS = 30 * 60_000;

/** @param {string} connectionString */
export async function createStatsDb(connectionString) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
  });
  // Serverless Postgres drops idle connections. Without a handler that would crash the process.
  pool.on('error', err => console.error('[stats-db] idle client error:', err.message));
  let lastBackup = 0;

  await pool.query(`CREATE TABLE IF NOT EXISTS stats_state (
    key text PRIMARY KEY,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);

  return {
    /** Returns the saved stats object, or null if nothing has been saved yet. Throws on errors. */
    async load() {
      const { rows } = await pool.query("SELECT data FROM stats_state WHERE key = 'current'");
      return rows[0]?.data ?? null;
    },
    /** @param {string} json serialized stats */
    async save(json) {
      const client = await pool.connect();
      try {
        const backup = Date.now() - lastBackup >= BACKUP_EVERY_MS;
        await client.query('BEGIN');
        if (backup) {
          await client.query(`INSERT INTO stats_state (key, data)
            SELECT 'previous', data FROM stats_state WHERE key = 'current'
            ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`);
        }
        await client.query(`INSERT INTO stats_state (key, data) VALUES ('current', $1::jsonb)
          ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [json]);
        await client.query('COMMIT');
        if (backup) lastBackup = Date.now();
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async loadKey(key) {
      const { rows } = await pool.query('SELECT data FROM stats_state WHERE key = $1', [key]);
      return rows[0]?.data ?? null;
    },
    async saveKey(key, json) {
      await pool.query(`INSERT INTO stats_state (key, data) VALUES ($1, $2::jsonb)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [key, json]);
    },
    async close() {
      await pool.end();
    },
  };
}
