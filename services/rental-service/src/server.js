import { readConfig } from "./config.js";
import { createDatabase, initializeDatabase } from "./db.js";
import { createRentalModel } from "./models/rentalModel.js";
import { createServiceClients } from "./serviceClients.js";
import { createApp } from "./app.js";

let pool;
let server;
let stopping = false;

async function shutdown() {
  if (stopping) return;
  stopping = true;
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
}

try {
  const config = readConfig();
  pool = createDatabase(config.database);
  await initializeDatabase(pool);

  const app = createApp({
    model: createRentalModel(pool),
    clients: createServiceClients(config),
    checkDatabase: () => pool.query("SELECT 1 FROM rentals LIMIT 1"),
    config,
  });
  server = app.listen(config.port, "0.0.0.0", () => {
    console.log(`Rental Service запущен на порту ${config.port}; PostgreSQL подключён.`);
  });
  server.on("error", async (error) => {
    console.error("Ошибка запуска HTTP-сервера:", error.code || error.name);
    process.exitCode = 1;
    await shutdown();
  });
} catch (error) {
  console.error("Не удалось запустить Rental Service:", error.code || error.message);
  process.exitCode = 1;
  await shutdown();
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
