import { AppError } from "./errors.js";

export const PROPERTY_TYPES = ["Квартира", "Студия", "Пентхаус", "Апартаменты"];
export const PROPERTY_STATUSES = ["published", "archived"];
const invalid = (message) => new AppError(400, "VALIDATION_ERROR", message);

function validateObject(value, allowedKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw invalid("Ожидается объект с допустимыми параметрами.");
  }
  if (Object.keys(value).some((key) => !allowedKeys.includes(key))) {
    throw invalid("Запрос содержит недопустимые поля.");
  }
}

function text(value, label, min, max, multiline = false) {
  const controls = multiline ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u : /[\x00-\x1f\x7f]/u;
  if (typeof value !== "string" || controls.test(value)) {
    throw invalid(`Укажите корректное значение поля «${label}».`);
  }
  const result = value.trim();
  if (result.length < min || result.length > max) {
    throw invalid(`Поле «${label}» должно содержать от ${min} до ${max} символов.`);
  }
  return result;
}

function optionalText(value, label, max) {
  if (value === null || (typeof value === "string" && !value.trim())) return null;
  return text(value, label, 1, max);
}

function number(value, label, min, max, integer = true) {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      (integer && !Number.isInteger(value)) || value < min || value > max) {
    throw invalid(`Поле «${label}» должно содержать ${integer ? "целое " : ""}число от ${min} до ${max}.`);
  }
  return value;
}

function enumValue(value, allowed, label) {
  if (!allowed.includes(value)) throw invalid(`Недопустимое значение поля «${label}».`);
  return value;
}

function imageUrl(value) {
  const urlText = optionalText(value, "Фото", 2048);
  if (urlText === null) return null;
  let url;
  try {
    url = new URL(urlText);
  } catch {
    throw invalid("Введите корректную ссылку на фото.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.href.length > 2048) {
    throw invalid("Для фото допустима ссылка HTTP или HTTPS.");
  }
  return url.href;
}

function benefits(value) {
  if (!Array.isArray(value) || value.length > 10) {
    throw invalid("Укажите не более 10 преимуществ.");
  }
  return [...new Set(value.map((item) => text(item, "Преимущество", 1, 100)))];
}

const requiredFields = {
  title: (value) => text(value, "Название", 3, 120),
  location: (value) => text(value, "Адрес или район", 3, 160),
  type: (value) => enumValue(value, PROPERTY_TYPES, "Тип недвижимости"),
  monthlyRent: (value) => number(value, "Аренда в месяц", 1, 10000000),
  rooms: (value) => number(value, "Комнаты", 1, 20),
  bathrooms: (value) => number(value, "Санузлы", 1, 10),
  area: (value) => Math.round(number(value, "Площадь", 1, 10000, false) * 100) / 100,
  description: (value) => text(value, "Описание", 10, 2000, true),
};

const optionalFields = {
  year: (value) => value === null ? null : number(value, "Год постройки", 1800, 2100),
  floor: (value) => optionalText(value, "Этаж", 50),
  condition: (value) => optionalText(value, "Состояние", 100),
  parking: (value) => optionalText(value, "Парковка", 100),
  benefits,
  image: imageUrl,
};

export function validateProperty(body, { partial = false } = {}) {
  validateObject(body, [
    ...Object.keys(requiredFields), ...Object.keys(optionalFields),
    ...(partial ? ["status"] : []),
  ]);
  const result = {};
  for (const [key, validate] of Object.entries(requiredFields)) {
    if (!partial || Object.hasOwn(body, key)) result[key] = validate(body[key]);
  }
  for (const [key, validate] of Object.entries(optionalFields)) {
    if (Object.hasOwn(body, key)) result[key] = validate(body[key]);
    else if (!partial) result[key] = key === "benefits" ? [] : null;
  }
  if (partial && Object.hasOwn(body, "status")) {
    result.status = enumValue(body.status, PROPERTY_STATUSES, "Статус");
  }
  if (!Object.keys(result).length) throw invalid("Укажите данные для изменения объявления.");
  return result;
}

export function validatePropertyId(id) {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw invalid("Некорректный идентификатор объявления.");
  }
  return id.toLowerCase();
}

function queryInt(value, label, min, max, fallback = null) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw invalid(`Некорректный параметр «${label}».`);
  }
  return number(Number(value), label, min, max);
}

export function validateCatalogQuery(query) {
  validateObject(query, ["type", "location", "minRent", "maxRent", "rooms", "minRooms", "limit", "offset"]);
  const result = {
    type: query.type === undefined ? null : enumValue(query.type, PROPERTY_TYPES, "Тип недвижимости"),
    location: query.location === undefined ? null : text(query.location, "Город или район", 1, 160).toLowerCase(),
    minRent: queryInt(query.minRent, "Минимальная аренда", 0, 10000000),
    maxRent: queryInt(query.maxRent, "Максимальная аренда", 0, 10000000),
    rooms: queryInt(query.rooms, "Комнаты", 1, 20),
    minRooms: queryInt(query.minRooms, "Минимум комнат", 1, 20),
    limit: queryInt(query.limit, "Размер страницы", 1, 100, 24),
    offset: queryInt(query.offset, "Смещение", 0, 1000000, 0),
  };
  if (result.minRent !== null && result.maxRent !== null && result.minRent > result.maxRent) {
    throw invalid("Минимальная аренда не может превышать максимальную.");
  }
  if (result.rooms !== null && result.minRooms !== null) {
    throw invalid("Укажите только один фильтр количества комнат.");
  }
  return result;
}
