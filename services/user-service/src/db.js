import pg from "pg";
import { readFile } from "node:fs/promises";

export function createDatabase(config) {
  const pool = new pg.Pool(config);
  pool.on("error", (error) => {
    console.error("PostgreSQL connection error:", error.code || error.name);
  });
  return pool;
}

export async function initializeDatabase(pool) {
  const schema = await readFile(new URL("../sql/001-users.sql", import.meta.url), "utf8");
  await pool.query(schema);
}
