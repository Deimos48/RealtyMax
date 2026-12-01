import express from "express";
import cookieParser from "cookie-parser";
import { createRentalController } from "./controllers/rentalController.js";
import { createRentalRoutes } from "./routes/rentalRoutes.js";
import { createAuth } from "./middleware/auth.js";
import { AppError, errorHandler } from "./errors.js";

export function createApp({ model, clients, checkDatabase, config }) {
  const app = express();
  const controller = createRentalController(model, clients);
  const auth = createAuth(config.jwtSecret);

  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api/rentals", (req, res, next) => {
    if (["POST", "PATCH"].includes(req.method) && !req.is("application/json")) {
      return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Ожидается Content-Type: application/json."));
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  app.use(cookieParser());

  app.get("/api/rentals/health", async (req, res) => {
    try {
      await checkDatabase();
      res.json({ service: "rental-service", status: "ok", database: "ok" });
    } catch {
      res.status(503).json({ service: "rental-service", status: "unavailable", database: "unavailable" });
    }
  });
  app.use("/api/rentals", createRentalRoutes(controller, auth));
  app.use((req, res, next) => next(new AppError(404, "NOT_FOUND", "Запрошенный ресурс не найден.")));
  app.use(errorHandler);
  return app;
}
