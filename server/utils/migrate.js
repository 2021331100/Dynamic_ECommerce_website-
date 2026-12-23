import { readdir, readFile } from "node:fs/promises";

const directory = new URL("../migrations/", import.meta.url);
const LOCK_ID = 727274;

// Applies each migrations/*.sql file once, in name order, each in its own transaction.
export const migrate = async (database, log = console.log) => {
  const client = await database.connect();
  try {
    // Only one instance migrates at a time when several start together.
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT NOW())"
    );
    const { rows } = await client.query("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));
    const files = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();

    for (const name of files) {
      if (applied.has(name)) continue;
      const sql = await readFile(new URL(name, directory), "utf8");
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw new Error(`Migration ${name} failed: ${error.message}`);
      }
      log(`Applied ${name}`);
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {});
    client.release();
  }
};
