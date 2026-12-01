import { AppError, alreadyDecided, rentalNotFound } from "../errors.js";
import { assertStatusPermission, validateId, validateNewRental, validateStatusChange } from "../validation.js";

export function createRentalController(model, clients) {
  return {
    async availability(req, res) {
      const propertyId = validateId(req.params.propertyId, "объявления");
      res.json({ hasApproved: await model.hasApproved(propertyId) });
    },

    async list(req, res) {
      res.json({ rentals: await model.listForActor(req.auth) });
    },

    async create(req, res) {
      const { propertyId, message } = validateNewRental(req.body);
      const [property, user] = await Promise.all([
        clients.getProperty(propertyId, req.auth.token),
        clients.getUser(req.auth.token),
      ]);
      if (user.id !== req.auth.userId || user.role !== "tenant") {
        throw new AppError(401, "UNAUTHORIZED", "Необходимо войти в аккаунт арендатора.");
      }
      if (!property) {
        throw new AppError(404, "PROPERTY_NOT_FOUND", "Объявление не найдено или снято с публикации.");
      }
      if (property.isDemo || !property.ownerId) {
        throw new AppError(409, "DEMO_PROPERTY", "На демонстрационное объявление нельзя подать заявку.");
      }
      if (property.status !== "published" || property.ownerId === user.id) {
        throw new AppError(409, "PROPERTY_UNAVAILABLE", "Объявление недоступно для подачи заявки.");
      }

      const rental = await model.create({ property, tenant: user, message });
      res.status(201).json({ rental });
    },

    async changeStatus(req, res) {
      const id = validateId(req.params.id);
      const status = validateStatusChange(req.body);
      assertStatusPermission(req.auth.role, status);

      if (status === "approved") {
        const rental = await model.findForActor(id, req.auth);
        if (!rental) throw rentalNotFound();
        if (rental.status !== "pending") throw alreadyDecided();
        const property = await clients.getProperty(rental.propertyId, req.auth.token);
        if (!property || property.status !== "published" || property.isDemo ||
            property.ownerId !== req.auth.userId) {
          throw new AppError(409, "PROPERTY_UNAVAILABLE",
            "Объявление недоступно. Опубликуйте его перед одобрением либо отклоните заявку.");
        }
      }

      const rental = await model.changeStatus(id, req.auth, status);
      res.json({ rental });
    },
  };
}
