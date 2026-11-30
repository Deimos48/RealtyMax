export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof AppError) {
    return res.status(error.status).json({ error: error.code, message: error.message });
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "INVALID_JSON", message: "Некорректный JSON." });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "BODY_TOO_LARGE", message: "Слишком большой запрос." });
  }

  if (error.status === 415) {
    return res.status(415).json({ error: "UNSUPPORTED_MEDIA_TYPE", message: "Неподдерживаемый формат запроса." });
  }

  if (error.code === "23505" && error.constraint === "users_email_key") {
    return res.status(409).json({ error: "EMAIL_EXISTS", message: "Пользователь с таким email уже существует." });
  }

  // Не возвращаем клиенту технические подробности, SQL или содержимое запроса.
  console.error("User Service error:", error.code || error.name);
  return res.status(500).json({ error: "INTERNAL_ERROR", message: "Не удалось выполнить запрос." });
}
