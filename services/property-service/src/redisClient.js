import { createClient } from "redis";

export function createRedisConnection(url) {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 2000,
      reconnectStrategy: (retries) => Math.min(200 + retries * 200, 5000),
    },
  });
  let reported = false;
  client.on("error", () => {
    if (!reported) {
      console.warn("Redis недоступен; Property Service читает из PostgreSQL.");
      reported = true;
    }
  });
  client.on("ready", () => {
    reported = false;
    console.log("Redis подключён.");
  });
  return client;
}
