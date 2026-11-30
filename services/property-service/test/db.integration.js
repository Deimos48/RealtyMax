import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "redis";
import { readConfig } from "../src/config.js";
import { createDatabase, initializeDatabase } from "../src/db.js";
import { createPropertyModel } from "../src/models/propertyModel.js";
import { createCatalogCache } from "../src/cache.js";
import { exercisePropertyApi } from "./scenario.js";

test("Интеграция Property Service с PostgreSQL и Redis", async () => {
  const config = readConfig();
  const pool = createDatabase(config.database);
  const redis = createClient({
    url: config.redisUrl,
    disableOfflineQueue: true,
    socket: { connectTimeout: 2000, reconnectStrategy: false },
  });
  redis.on("error", () => {});
  const cache = createCatalogCache(redis, config.cacheTtlSeconds);
  const ownerId = randomUUID();

  try {
    await initializeDatabase(pool);
    await redis.connect();
    await cache.invalidate();
    const { rows: demos } = await pool.query("SELECT COUNT(*)::int AS count FROM properties WHERE is_demo");
    assert.equal(demos[0].count, 6);
    const id = await exercisePropertyApi({
      model: createPropertyModel(pool),
      cache,
      checkDatabase: () => pool.query("SELECT 1 FROM properties LIMIT 1"),
      ownerId,
    });
    const { rows } = await pool.query(
      "SELECT owner_id, monthly_rent, status FROM properties WHERE id = $1", [id],
    );
    assert.deepEqual(rows[0], { owner_id: ownerId, monthly_rent: 75000, status: "published" });
  } finally {
    try {
      // Удаляем только объявления отдельного временного тестового владельца.
      await pool.query("DELETE FROM properties WHERE owner_id = $1", [ownerId]);
      await cache.invalidate();
    } finally {
      if (redis.isOpen) await redis.disconnect();
      await pool.end();
    }
  }
});
