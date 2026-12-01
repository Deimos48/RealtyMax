import { Router } from "express";
import { asyncHandler } from "../errors.js";

export function createRentalRoutes(controller, auth) {
  const router = Router();
  router.get("/availability/:propertyId", asyncHandler(controller.availability));
  router.get("/my", auth.requireAuth, auth.requireRole("tenant"), asyncHandler(controller.list));
  router.get("/incoming", auth.requireAuth, auth.requireRole("landlord"), asyncHandler(controller.list));
  router.post("/", auth.requireAuth, auth.requireRole("tenant"), asyncHandler(controller.create));
  router.patch("/:id/status", auth.requireAuth, asyncHandler(controller.changeStatus));
  return router;
}
