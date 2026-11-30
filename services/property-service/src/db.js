import pg from "pg";
import { readFile } from "node:fs/promises";

export function createDatabase(config) {
  const pool = new pg.Pool(config);
  pool.on("error", (error) => console.error("PostgreSQL connection error:", error.code || error.name));
  return pool;
}

export async function initializeDatabase(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const filename of ["001-properties.sql", "002-demo-properties.sql"]) {
      const sql = await readFile(new URL("../sql/" + filename, import.meta.url), "utf8");
      await client.query(sql);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
