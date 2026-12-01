import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const secret = () => randomBytes(32).toString("hex");
const file = new URL("../.env", import.meta.url);
const defaults = {
  POSTGRES_PASSWORD: secret,
  USER_DB_PASSWORD: secret,
  PROPERTY_DB_PASSWORD: secret,
  RENTAL_DB_PASSWORD: secret,
  JWT_SECRET: secret,
  HTTP_PORT: () => "8080",
  COOKIE_SECURE: () => "false",
};
const entries = (keys) => keys.map((key) => `${key}=${defaults[key]()}`).join("\n") + "\n";

try {
  writeFileSync(file,
    "# Локальная конфигурация RealtyMax. Не добавлять в Git.\n" + entries(Object.keys(defaults)),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Локальный .env создан.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;

  // При обновлении проекта добавляем только новые настройки, не меняя прежние секреты.
  const current = readFileSync(file, "utf8");
  const present = new Set([...current.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)]
    .map((match) => match[1]));
  const missing = Object.keys(defaults).filter((key) => !present.has(key));
  if (missing.length) {
    const separator = current.length && !current.endsWith("\n") ? "\n" : "";
    appendFileSync(file, separator + entries(missing), "utf8");
    console.log("В .env добавлены новые настройки: " + missing.join(", "));
  } else {
    console.log(".env уже существует, значения не изменены.");
  }
}
