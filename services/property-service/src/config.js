export function readConfig(env = process.env) {
  const required = (key) => {
    if (!env[key]) throw new Error(`Не задана переменная окружения ${key}`);
    return env[key];
  };

  const integer = (value, name, min, max) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      throw new Error(`Некорректное значение ${name}`);
    }
    return number;
  };

  const jwtSecret = required("JWT_SECRET");
  if (Buffer.byteLength(jwtSecret) < 32) {
    throw new Error("JWT_SECRET должен содержать не менее 32 байт");
  }
  const redisUrl = env.REDIS_URL || "redis://127.0.0.1:6379";
  if (!["redis:", "rediss:"].includes(new URL(redisUrl).protocol)) {
    throw new Error("REDIS_URL должен быть адресом Redis");
  }

  return {
    port: integer(env.PORT || "4002", "PORT", 1, 65535),
    database: {
      host: env.DB_HOST || "127.0.0.1",
      port: integer(env.DB_PORT || "5432", "DB_PORT", 1, 65535),
      database: env.DB_NAME || "properties_db",
      user: env.DB_USER || "properties_app",
      password: required("DB_PASSWORD"),
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    },
    jwtSecret,
    redisUrl,
    cacheTtlSeconds: integer(env.CACHE_TTL_SECONDS || "60", "CACHE_TTL_SECONDS", 1, 3600),
  };
}
