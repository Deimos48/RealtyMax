import { AppError } from "../errors.js";
import { validateCatalogQuery, validateProperty, validatePropertyId } from "../validation.js";

const notFound = () => new AppError(404, "PROPERTY_NOT_FOUND", "Объявление не найдено или недоступно.");

export function createPropertyController(model, cache) {
  return {
    async list(req, res) {
      const filters = validateCatalogQuery(req.query);
      const result = await cache.readThrough("list", filters, () => model.search(filters));
      res.set("X-Cache", result.status).json(result.data);
    },

    async getById(req, res) {
      const id = validatePropertyId(req.params.id);
      const result = await cache.readThrough("detail", id, () => model.findPublishedById(id));
      if (!result.data) throw notFound();
      res.set("X-Cache", result.status).json({ property: result.data });
    },

    async getForRental(req, res) {
      const id = validatePropertyId(req.params.id);
      const property = await model.findForRental(id);
      if (!property || (property.status !== "published" && property.ownerId !== req.auth.userId)) {
        throw notFound();
      }
      res.json({ property });
    },

    async listMine(req, res) {
      const properties = await model.listOwned(req.auth.userId);
      res.json({ properties });
    },

    async create(req, res) {
      const data = validateProperty(req.body);
      const property = await model.create(req.auth.userId, data);
      await cache.invalidate();
      res.status(201).json({ property });
    },

    async update(req, res) {
      const id = validatePropertyId(req.params.id);
      const changes = validateProperty(req.body, { partial: true });
      const property = await model.update(id, req.auth.userId, changes);
      if (!property) throw notFound();
      await cache.invalidate();
      res.json({ property });
    },
  };
}
