import jwt from "jsonwebtoken";
import { AppError } from "../errors.js";
import { isUuid } from "../validation.js";

export const SESSION_COOKIE = "realtymax_session";
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Необходимо войти в аккаунт.");

export function createAuth(jwtSecret) {
  const requireAuth = (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) return next(unauthorized());
    try {
      const claims = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
        issuer: "realtymax-user-service",
        audience: "realtymax-api",
      });
      if (!isUuid(claims.sub) || !["tenant", "landlord"].includes(claims.role) ||
          !Number.isFinite(claims.exp)) {
        return next(unauthorized());
      }
      // Токен передаётся только внутренним сервисам, не хранится в БД.
      req.auth = { userId: claims.sub.toLowerCase(), role: claims.role, token };
      return next();
    } catch {
      return next(unauthorized());
    }
  };

  const requireRole = (role) => (req, res, next) => {
    if (req.auth?.role !== role) {
      const message = role === "tenant" ? "Операция доступна арендаторам." : "Операция доступна арендодателям.";
      return next(new AppError(403, "FORBIDDEN", message));
    }
    return next();
  };

  return { requireAuth, requireRole };
}
