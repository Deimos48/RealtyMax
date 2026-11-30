import { readConfig } from "./config.js";
import { createDatabase, initializeDatabase } from "./db.js";
import { createUserModel } from "./models/userModel.js";
import { createApp } from "./app.js";

let pool;
let server;

try {
  const config = readConfig();
  pool = createDatabase(config.database);

  await initializeDatabase(pool);

  const app = createApp({
    model: createUserModel(pool),
    checkDatabase: () => pool.query("SELECT 1 FROM users LIMIT 1"),
    config,
  });

  server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`User Service запущен на порту ${config.port}; PostgreSQL подключён.`);
  });

  server.on("error", async (error) => {
    console.error("Ошибка запуска HTTP-сервера:", error.code || error.name);
    await pool.end();
    process.exitCode = 1;
  });
} catch (error) {
  console.error("Не удалось запустить User Service:", error.code || error.message);
  if (pool) {
    await pool.end();
  }
  process.exitCode = 1;
}

function shutdown() {
  if (!server?.listening) {
    return;
  }
  server.close(async () => {
    await pool.end();
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
