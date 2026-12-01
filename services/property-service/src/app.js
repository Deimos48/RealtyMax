import express from "express";
import cookieParser from "cookie-parser";
import { createPropertyController } from "./controllers/propertyController.js";
import { createPropertyRoutes } from "./routes/propertyRoutes.js";
import { createAuth } from "./middleware/auth.js";
import { AppError, asyncHandler, errorHandler } from "./errors.js";

export function createApp({ model, cache, checkDatabase, config }) {
  const app = express();
  const controller = createPropertyController(model, cache);
  const auth = createAuth(config.jwtSecret);

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api/properties", (req, res, next) => {
    if (["POST", "PATCH"].includes(req.method) && !req.is("application/json")) {
      return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Ожидается Content-Type: application/json."));
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  app.use(cookieParser());

  // Внутренний контракт для Rental Service: gateway этот путь не публикует.
  app.get("/internal/properties/:id", auth.requireAuth, asyncHandler(controller.getForRental));

  app.get("/api/properties/health", async (req, res) => {
    const redisStatus = cache.isAvailable() ? "ok" : "unavailable";
    try {
      await checkDatabase();
      res.json({ service: "property-service", status: "ok", database: "ok", cache: redisStatus });
    } catch {
      res.status(503).json({
        service: "property-service", status: "unavailable", database: "unavailable", cache: redisStatus,
      });
    }
  });
  app.use("/api/properties", createPropertyRoutes(controller, auth));
  app.use((req, res, next) => next(new AppError(404, "NOT_FOUND", "Запрошенный ресурс не найден.")));
  app.use(errorHandler);
  return app;
}
