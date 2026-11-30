import { Router } from "express";
import { asyncHandler } from "../errors.js";

export function createPropertyRoutes(controller, auth) {
  const router = Router();
  router.get("/", asyncHandler(controller.list));
  router.get("/my", auth.requireAuth, auth.requireLandlord, asyncHandler(controller.listMine));
  router.get("/:id", asyncHandler(controller.getById));
  router.post("/", auth.requireAuth, auth.requireLandlord, asyncHandler(controller.create));
  router.patch("/:id", auth.requireAuth, auth.requireLandlord, asyncHandler(controller.update));
  return router;
}
