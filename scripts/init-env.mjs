import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const secret = () => randomBytes(32).toString("hex");
const file = new URL("../.env", import.meta.url);
const values = [
  "# Локальная конфигурация RealtyMax. Не добавлять в Git.",
  `POSTGRES_PASSWORD=${secret()}`,
  `USER_DB_PASSWORD=${secret()}`,
  `JWT_SECRET=${secret()}`,
  "HTTP_PORT=8080",
  "COOKIE_SECURE=false",
  "",
].join("\n");

try {
  writeFileSync(file, values, { flag: "wx", mode: 0o600 });
  console.log("Локальный .env создан.");
} catch (error) {
  if (error.code === "EEXIST") {
    console.log(".env уже существует, значения не изменены.");
  } else {
    throw error;
  }
}
