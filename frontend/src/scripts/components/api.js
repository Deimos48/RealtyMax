import { demoProperties } from "../../data/demoProperties.js";

// Каталог подключим к Property Service на следующем этапе.
export const getCatalogData = async () => ({
  properties: demoProperties,
});

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const request = async (path, { method = "GET", body } = {}) => {
  let response;
  try {
    response = await fetch("/api/users" + path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError("Не удалось подключиться к серверу. Попробуйте ещё раз.", 0);
  }

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data?.message || (response.status >= 500
      ? "Сервис временно недоступен."
      : "Не удалось выполнить запрос."), response.status);
  }
  if (!data) {
    throw new ApiError("Получен неожиданный ответ сервера.", response.status);
  }

  return data;
};

export const loginUser = (body) =>
  request("/login", { method: "POST", body }).then((data) => data.user);

export const registerUser = (body) =>
  request("/register", { method: "POST", body }).then((data) => data.user);

export const getCurrentUser = () =>
  request("/me").then((data) => data.user);

export const updateUserProfile = (body) =>
  request("/me", { method: "PATCH", body }).then((data) => data.user);

export const logoutUser = () =>
  request("/logout", { method: "POST", body: {} });
