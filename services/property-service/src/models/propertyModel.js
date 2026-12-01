const publicFields = `
  id, owner_id AS "ownerId", title, location, property_type AS "type",
  monthly_rent AS "monthlyRent", rooms, bathrooms, area::double precision AS area,
  year, floor_text AS floor, condition_text AS "condition", parking, description,
  benefits, image_url AS image, status, is_demo AS "isDemo",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

const columns = Object.freeze({
  title: "title",
  location: "location",
  type: "property_type",
  monthlyRent: "monthly_rent",
  rooms: "rooms",
  bathrooms: "bathrooms",
  area: "area",
  year: "year",
  floor: "floor_text",
  condition: "condition_text",
  parking: "parking",
  description: "description",
  benefits: "benefits",
  image: "image_url",
  status: "status",
});

export function createPropertyModel(pool) {
  return {
    async search(filters) {
      const params = [];
      const where = ["status = 'published'"];
      const param = (value) => {
        params.push(value);
        return "$" + params.length;
      };
      if (filters.type !== null) where.push("property_type = " + param(filters.type));
      if (filters.location !== null) {
        where.push("strpos(lower(location), " + param(filters.location) + "::text) > 0");
      }
      if (filters.minRent !== null) where.push("monthly_rent >= " + param(filters.minRent));
      if (filters.maxRent !== null) where.push("monthly_rent <= " + param(filters.maxRent));
      if (filters.rooms !== null) where.push("rooms = " + param(filters.rooms));
      if (filters.minRooms !== null) where.push("rooms >= " + param(filters.minRooms));
      const limit = param(filters.limit + 1);
      const offset = param(filters.offset);
      const { rows } = await pool.query(
        `SELECT ${publicFields} FROM properties
         WHERE ${where.join(" AND ")}
         ORDER BY created_at DESC, id ASC
         LIMIT ${limit} OFFSET ${offset}`,
        params,
      );
      return {
        properties: rows.slice(0, filters.limit),
        nextOffset: rows.length > filters.limit ? filters.offset + filters.limit : null,
      };
    },

    async findPublishedById(id) {
      const { rows } = await pool.query(
        `SELECT ${publicFields} FROM properties WHERE id = $1 AND status = 'published'`,
        [id],
      );
      return rows[0] || null;
    },

    async findForRental(id) {
      // Rental Service получает актуальные условия непосредственно из БД, без кеша.
      const { rows } = await pool.query(
        `SELECT id, owner_id AS "ownerId", title, location, monthly_rent AS "monthlyRent",
                status, is_demo AS "isDemo"
         FROM properties WHERE id = $1`,
        [id],
      );
      return rows[0] || null;
    },

    async listOwned(ownerId) {
      const { rows } = await pool.query(
        `SELECT ${publicFields} FROM properties
         WHERE owner_id = $1 AND NOT is_demo
         ORDER BY created_at DESC, id ASC`,
        [ownerId],
      );
      return rows;
    },

    async create(ownerId, data) {
      const { rows } = await pool.query(
        `INSERT INTO properties (
           owner_id, title, location, property_type, monthly_rent, rooms, bathrooms,
           area, year, floor_text, condition_text, parking, description, benefits, image_url
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING ${publicFields}`,
        [ownerId, data.title, data.location, data.type, data.monthlyRent, data.rooms,
          data.bathrooms, data.area, data.year, data.floor, data.condition, data.parking,
          data.description, data.benefits, data.image],
      );
      return rows[0];
    },

    async update(id, ownerId, changes) {
      const params = [id, ownerId];
      // SQL-идентификаторы выбираются только из фиксированного списка.
      const assignments = Object.entries(changes).map(([field, value]) => {
        if (!Object.hasOwn(columns, field)) throw new Error("Unknown property field");
        params.push(value);
        return columns[field] + " = $" + params.length;
      });
      const { rows } = await pool.query(
        `UPDATE properties SET ${assignments.join(", ")}, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND owner_id = $2 AND NOT is_demo
         RETURNING ${publicFields}`,
        params,
      );
      return rows[0] || null;
    },
  };
}
