export function readConfig(env = process.env) {
  const required = (key) => {
    const value = env[key];
    if (!value) {
      throw new Error(`Не задана переменная окружения ${key}`);
    }
    return value;
  };

  const port = (value, name) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 65535) {
      throw new Error(`Некорректный порт ${name}`);
    }
    return number;
  };

  const jwtSecret = required("JWT_SECRET");
  if (Buffer.byteLength(jwtSecret) < 32) {
    throw new Error("JWT_SECRET должен содержать не менее 32 байт");
  }

  const cookieSecure = env.COOKIE_SECURE || "false";
  if (!["true", "false"].includes(cookieSecure)) {
    throw new Error("COOKIE_SECURE должен иметь значение true или false");
  }

  return {
    port: port(env.PORT || "4001", "PORT"),
    database: {
      host: env.DB_HOST || "127.0.0.1",
      port: port(env.DB_PORT || "5432", "DB_PORT"),
      database: env.DB_NAME || "users_db",
      user: env.DB_USER || "users_app",
      password: required("DB_PASSWORD"),
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    },
    jwtSecret,
    cookieSecure: cookieSecure === "true",
  };
}
