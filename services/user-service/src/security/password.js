import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const keyLength = 64;
const saltLength = 16;
const scheme = "scrypt-v1";

// Хеш содержит версию схемы, индивидуальную соль и производный ключ.
export async function hashPassword(password) {
  const salt = randomBytes(saltLength);
  const key = await deriveKey(password, salt, keyLength, options);
  return [scheme, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password, passwordHash) {
  if (typeof passwordHash !== "string") {
    return false;
  }
  const [version, saltText, keyText, ...rest] = passwordHash.split("$");
  if (version !== scheme || !saltText || !keyText || rest.length) {
    return false;
  }
  const salt = Buffer.from(saltText, "base64url");
  const expected = Buffer.from(keyText, "base64url");
  if (salt.length !== saltLength || expected.length !== keyLength) {
    return false;
  }
  const actual = await deriveKey(password, salt, keyLength, options);
  return timingSafeEqual(expected, actual);
}

// Для отсутствующего аккаунта выполняется такая же операция проверки пароля.
export const dummyPasswordHash = [
  scheme,
  Buffer.alloc(saltLength).toString("base64url"),
  Buffer.alloc(keyLength).toString("base64url"),
].join("$");
