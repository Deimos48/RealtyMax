import jwt from "jsonwebtoken";
import { AppError } from "../errors.js";
import { USER_ROLES } from "../validation.js";

export const SESSION_COOKIE = "realtymax_session";
export const SESSION_TTL_SECONDS = 3600;
export const TOKEN_ISSUER = "realtymax-user-service";
export const TOKEN_AUDIENCE = "realtymax-api";

export function createSession({ jwtSecret, cookieSecure }) {
  const cookieOptions = {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: "strict",
    path: "/api",
  };

  const clear = (res) => res.clearCookie(SESSION_COOKIE, cookieOptions);
  const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Необходимо войти в аккаунт.");

  return {
    issue(res, user) {
      const token = jwt.sign({ role: user.role }, jwtSecret, {
        algorithm: "HS256",
        subject: user.id,
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
        expiresIn: SESSION_TTL_SECONDS,
      });
      res.cookie(SESSION_COOKIE, token, {
        ...cookieOptions,
        maxAge: SESSION_TTL_SECONDS * 1000,
      });
    },

    clear,

    requireAuth(req, res, next) {
      const token = req.cookies?.[SESSION_COOKIE];
      if (!token) {
        return next(unauthorized());
      }
      try {
        const claims = jwt.verify(token, jwtSecret, {
          algorithms: ["HS256"],
          issuer: TOKEN_ISSUER,
          audience: TOKEN_AUDIENCE,
        });
        if (typeof claims.sub !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.sub) ||
            !USER_ROLES.includes(claims.role) ||
            !Number.isFinite(claims.exp)) {
          throw unauthorized();
        }
        req.auth = { userId: claims.sub, role: claims.role };
        return next();
      } catch {
        clear(res);
        return next(unauthorized());
      }
    },
  };
}
