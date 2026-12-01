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

export const rentalNotFound = () => new AppError(404, "RENTAL_NOT_FOUND", "Заявка не найдена.");
export const alreadyDecided = () => new AppError(409, "ALREADY_DECIDED", "Заявка уже рассмотрена или отменена.");
export const duplicateRental = () =>
  new AppError(409, "ACTIVE_RENTAL_EXISTS", "У вас уже есть активная заявка на этот объект.");
export const alreadyApproved = () =>
  new AppError(409, "PROPERTY_ALREADY_APPROVED", "По этому объявлению уже одобрена заявка.");

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.code === "23505") {
    if (error.constraint === "rentals_active_tenant_property_idx") error = duplicateRental();
    else if (error.constraint === "rentals_approved_property_idx") error = alreadyApproved();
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
  console.error("Rental Service error:", error.code || error.name);
  return res.status(500).json({ error: "INTERNAL_ERROR", message: "Не удалось выполнить запрос." });
}
