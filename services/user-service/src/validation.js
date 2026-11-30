import { AppError } from "./errors.js";

export const USER_ROLES = ["tenant", "landlord"];

const invalid = (message) => new AppError(400, "VALIDATION_ERROR", message);

function validateObject(body, allowedKeys) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw invalid("Ожидается JSON-объект.");
  }
  if (Object.keys(body).some((key) => !allowedKeys.includes(key))) {
    throw invalid("Запрос содержит недопустимые поля.");
  }
}

function validateName(value) {
  if (typeof value !== "string" || /[\x00-\x1f\x7f]/u.test(value)) {
    throw invalid("Укажите корректное имя.");
  }
  const name = value.trim();
  if (name.length < 2 || name.length > 100) {
    throw invalid("Имя должно содержать от 2 до 100 символов.");
  }
  return name;
}

function normalizeEmail(value) {
  if (typeof value !== "string") {
    throw invalid("Укажите корректный email.");
  }
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/u.test(email)) {
    throw invalid("Укажите корректный email.");
  }
  return email;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw invalid("Пароль должен содержать от 8 до 128 символов.");
  }
  return value;
}

function validateAvatar(value) {
  if (value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" || value.length > 2048) {
    throw invalid("Некорректная ссылка на аватар.");
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    throw invalid("Некорректная ссылка на аватар.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 2048) {
    throw invalid("Для аватара допустима ссылка HTTP или HTTPS.");
  }
  return url.href;
}

export function validateRegistration(body) {
  validateObject(body, ["name", "email", "password", "role"]);
  if (!USER_ROLES.includes(body.role)) {
    throw invalid("Выберите роль арендатора или арендодателя.");
  }
  return {
    name: validateName(body.name),
    email: normalizeEmail(body.email),
    password: validatePassword(body.password),
    role: body.role,
  };
}

export function validateLogin(body) {
  validateObject(body, ["email", "password"]);
  return { email: normalizeEmail(body.email), password: validatePassword(body.password) };
}

export function validateProfile(body) {
  validateObject(body, ["name", "avatar"]);
  const changes = {};
  if (Object.hasOwn(body, "name")) {
    changes.name = validateName(body.name);
  }
  if (Object.hasOwn(body, "avatar")) {
    changes.avatar = validateAvatar(body.avatar);
  }
  if (Object.keys(changes).length === 0) {
    throw invalid("Укажите данные для изменения профиля.");
  }
  return changes;
}
