import express from "express";
import cookieParser from "cookie-parser";
import { createUserController } from "./controllers/userController.js";
import { createUserRoutes } from "./routes/userRoutes.js";
import { createSession } from "./security/session.js";
import { AppError, errorHandler } from "./errors.js";

// Фабрика приложения позволяет тестировать HTTP API отдельно от запуска сервера.
export function createApp({ model, checkDatabase, config }) {
  const app = express();
  const session = createSession(config);
  const controller = createUserController(model, session);

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Изменяющие запросы принимают только JSON. Клиент и API работают на одном origin.
  app.use("/api/users", (req, res, next) => {
    if (["POST", "PATCH"].includes(req.method) && !req.is("application/json")) {
      return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Ожидается Content-Type: application/json."));
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  app.use(cookieParser());

  app.get("/api/users/health", async (req, res) => {
    try {
      await checkDatabase();
      res.json({ service: "user-service", status: "ok", database: "ok" });
    } catch {
      res.status(503).json({ service: "user-service", status: "unavailable", database: "unavailable" });
    }
  });

  app.use("/api/users", createUserRoutes(controller, session));
  app.use((req, res, next) => next(new AppError(404, "NOT_FOUND", "Запрошенный ресурс не найден.")));
  app.use(errorHandler);

  return app;
}
