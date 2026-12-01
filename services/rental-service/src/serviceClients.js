import { AppError } from "./errors.js";
import { SESSION_COOKIE } from "./middleware/auth.js";
import { isUuid } from "./validation.js";

const unavailable = () => new AppError(503, "DEPENDENCY_UNAVAILABLE",
  "Не удалось получить данные другого сервиса. Попробуйте ещё раз.");
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Необходимо войти в аккаунт.");

export function createServiceClients(config, fetchImpl = globalThis.fetch) {
  async function getJson(origin, path, token, { allowNotFound = false } = {}) {
    let response;
    try {
      response = await fetchImpl(new URL(path, origin), {
        method: "GET",
        headers: { Cookie: SESSION_COOKIE + "=" + token, Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
    } catch {
      throw unavailable();
    }
    if (response.status === 401) throw unauthorized();
    if (response.status === 404 && allowNotFound) return null;
    if (!response.ok) throw unavailable();
    try {
      return await response.json();
    } catch {
      throw unavailable();
    }
  }

  return {
    async getUser(token) {
      const data = await getJson(config.userServiceUrl, "/api/users/me", token);
      const user = data?.user;
      if (!user || !isUuid(user.id) || typeof user.name !== "string" ||
          user.name.length < 2 || user.name.length > 100 ||
          !["tenant", "landlord"].includes(user.role)) {
        throw unavailable();
      }
      return { id: user.id.toLowerCase(), name: user.name, role: user.role };
    },

    async getProperty(id, token) {
      const data = await getJson(
        config.propertyServiceUrl, "/internal/properties/" + encodeURIComponent(id), token,
        { allowNotFound: true },
      );
      if (data === null) return null;
      const property = data?.property;
      if (!property || !isUuid(property.id) || property.id.toLowerCase() !== id ||
          !(property.ownerId === null || isUuid(property.ownerId)) ||
          typeof property.title !== "string" || property.title.length < 3 || property.title.length > 120 ||
          typeof property.location !== "string" || property.location.length < 3 || property.location.length > 160 ||
          !Number.isInteger(property.monthlyRent) || property.monthlyRent < 1 || property.monthlyRent > 10000000 ||
          !["published", "archived"].includes(property.status) || typeof property.isDemo !== "boolean") {
        throw unavailable();
      }
      return {
        id: property.id.toLowerCase(),
        ownerId: property.ownerId?.toLowerCase() ?? null,
        title: property.title,
        location: property.location,
        monthlyRent: property.monthlyRent,
        status: property.status,
        isDemo: property.isDemo,
      };
    },
  };
}
