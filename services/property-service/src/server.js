import { readConfig } from "./config.js";
import { createDatabase, initializeDatabase } from "./db.js";
import { createRedisConnection } from "./redisClient.js";
import { createCatalogCache } from "./cache.js";
import { createPropertyModel } from "./models/propertyModel.js";
import { createApp } from "./app.js";

let pool;
let redis;
let server;
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;
  if (server?.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    if (redis?.isOpen) await redis.disconnect();
  } catch {
    // Redis может быть уже отключён.
  }
  if (pool) await pool.end();
}

try {
  const config = readConfig();
  pool = createDatabase(config.database);
  await initializeDatabase(pool);

  redis = createRedisConnection(config.redisUrl);
  redis.connect().catch(() => console.warn("Не удалось подключить Redis."));
  const cache = createCatalogCache(redis, config.cacheTtlSeconds);
  await cache.invalidate();

  const app = createApp({
    model: createPropertyModel(pool),
    cache,
    checkDatabase: () => pool.query("SELECT 1 FROM properties LIMIT 1"),
    config,
  });
  server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`Property Service запущен на порту ${config.port}; PostgreSQL подключён.`);
  });
  server.on("error", async (error) => {
    console.error("Ошибка запуска HTTP-сервера:", error.code || error.name);
    process.exitCode = 1;
    await shutdown();
  });
} catch (error) {
  console.error("Не удалось запустить Property Service:", error.code || error.message);
  process.exitCode = 1;
  await shutdown();
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
