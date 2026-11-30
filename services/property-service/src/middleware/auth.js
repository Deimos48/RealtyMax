import jwt from "jsonwebtoken";
import { AppError } from "../errors.js";

// Контракт токена совпадает с User Service. Хранилище пользователей не используется.
const cookieName = "realtymax_session";
const issuer = "realtymax-user-service";
const audience = "realtymax-api";
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Необходимо войти в аккаунт.");

export function createAuth(jwtSecret) {
  const requireAuth = (req, res, next) => {
    const token = req.cookies?.[cookieName];
    if (!token) return next(unauthorized());

    try {
      const claims = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
        issuer,
        audience,
      });
      if (typeof claims.sub !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.sub) ||
          !["tenant", "landlord"].includes(claims.role) ||
          !Number.isFinite(claims.exp)) {
        return next(unauthorized());
      }
      req.auth = { userId: claims.sub, role: claims.role };
      return next();
    } catch {
      return next(unauthorized());
    }
  };

  const requireLandlord = (req, res, next) => {
    if (req.auth?.role !== "landlord") {
      return next(new AppError(403, "FORBIDDEN", "Управление объявлениями доступно арендодателям."));
    }
    return next();
  };

  return { requireAuth, requireLandlord };
}
