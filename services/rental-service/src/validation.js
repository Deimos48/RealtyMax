import { AppError } from "./errors.js";

const invalid = (message) => new AppError(400, "VALIDATION_ERROR", message);
export const isUuid = (value) => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function validateId(value, label = "заявки") {
  if (!isUuid(value)) throw invalid(`Некорректный идентификатор ${label}.`);
  return value.toLowerCase();
}

function validateObject(body, allowedKeys) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowedKeys.includes(key))) {
    throw invalid("Запрос содержит недопустимые поля.");
  }
}

export function validateNewRental(body) {
  validateObject(body, ["propertyId", "message"]);
  const message = body.message === undefined ? "" : body.message;
  if (typeof message !== "string" || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(message) ||
      message.trim().length > 1000) {
    throw invalid("Сообщение должно содержать не более 1000 символов.");
  }
  return { propertyId: validateId(body.propertyId, "объявления"), message: message.trim() };
}

export function validateStatusChange(body) {
  validateObject(body, ["status"]);
  if (!["approved", "rejected", "cancelled"].includes(body.status)) {
    throw invalid("Недопустимый статус заявки.");
  }
  return body.status;
}

export function assertStatusPermission(role, status) {
  const allowed = role === "tenant" ? ["cancelled"] :
    role === "landlord" ? ["approved", "rejected"] : [];
  if (!allowed.includes(status)) {
    throw new AppError(403, "FORBIDDEN", "Эта операция недоступна для вашей роли.");
  }
}
