import { Router } from "express";
import { asyncHandler } from "../errors.js";

export function createUserRoutes(controller, session) {
  const router = Router();

  router.post("/register", asyncHandler(controller.register));
  router.post("/login", asyncHandler(controller.login));
  router.post("/logout", controller.logout);
  router.get("/me", session.requireAuth, asyncHandler(controller.getMe));
  router.patch("/me", session.requireAuth, asyncHandler(controller.updateMe));

  return router;
}
