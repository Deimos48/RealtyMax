export function readConfig(env = process.env) {
  const required = (key) => {
    if (!env[key]) throw new Error(`Не задана переменная окружения ${key}`);
    return env[key];
  };
  const port = (value, name) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 65535) {
      throw new Error(`Некорректный порт ${name}`);
    }
    return number;
  };
  const origin = (value, name) => {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) {
      throw new Error(`Некорректный адрес ${name}`);
    }
    return url.origin;
  };

  const jwtSecret = required("JWT_SECRET");
  if (Buffer.byteLength(jwtSecret) < 32) {
    throw new Error("JWT_SECRET должен содержать не менее 32 байт");
  }
  return {
    port: port(env.PORT || "4003", "PORT"),
    database: {
      host: env.DB_HOST || "127.0.0.1",
      port: port(env.DB_PORT || "5432", "DB_PORT"),
      database: env.DB_NAME || "rentals_db",
      user: env.DB_USER || "rentals_app",
      password: required("DB_PASSWORD"),
      max: 10,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    },
    jwtSecret,
    userServiceUrl: origin(env.USER_SERVICE_URL || "http://127.0.0.1:4001", "USER_SERVICE_URL"),
    propertyServiceUrl: origin(env.PROPERTY_SERVICE_URL || "http://127.0.0.1:4002", "PROPERTY_SERVICE_URL"),
  };
}
