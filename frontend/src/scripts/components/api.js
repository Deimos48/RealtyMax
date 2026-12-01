export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const request = async (path, { method = "GET", body } = {}) => {
  let response;
  try {
    response = await fetch(path, {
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
  request("/api/users/login", { method: "POST", body }).then((data) => data.user);

export const registerUser = (body) =>
  request("/api/users/register", { method: "POST", body }).then((data) => data.user);

export const getCurrentUser = () =>
  request("/api/users/me").then((data) => data.user);

export const updateUserProfile = (body) =>
  request("/api/users/me", { method: "PATCH", body }).then((data) => data.user);

export const logoutUser = () =>
  request("/api/users/logout", { method: "POST", body: {} });

export const getCatalogData = (filters = {}) => {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") params.set(name, String(value));
  }
  const query = params.toString();
  return request("/api/properties" + (query ? "?" + query : ""));
};

export const getPropertyById = (id) =>
  request("/api/properties/" + encodeURIComponent(id)).then((data) => data.property);

export const getMyProperties = () =>
  request("/api/properties/my").then((data) => data.properties);

export const createProperty = (body) =>
  request("/api/properties", { method: "POST", body }).then((data) => data.property);

export const updateProperty = (id, body) =>
  request("/api/properties/" + encodeURIComponent(id), { method: "PATCH", body })
    .then((data) => data.property);

export const getRentalAvailability = (propertyId) =>
  request("/api/rentals/availability/" + encodeURIComponent(propertyId));

export const getMyRentals = () =>
  request("/api/rentals/my").then((data) => data.rentals);

export const getIncomingRentals = () =>
  request("/api/rentals/incoming").then((data) => data.rentals);

export const createRental = (body) =>
  request("/api/rentals", { method: "POST", body }).then((data) => data.rental);

export const changeRentalStatus = (id, status) =>
  request("/api/rentals/" + encodeURIComponent(id) + "/status", { method: "PATCH", body: { status } })
    .then((data) => data.rental);
