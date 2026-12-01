import { AppError, alreadyApproved, alreadyDecided, duplicateRental, rentalNotFound } from "../errors.js";
import { assertStatusPermission } from "../validation.js";

const fields = `
  id, property_id AS "propertyId", tenant_id AS "tenantId", landlord_id AS "landlordId",
  tenant_name AS "tenantName", property_title AS "propertyTitle",
  property_location AS "propertyLocation", monthly_rent AS "monthlyRent",
  message, status, decision_reason AS "decisionReason",
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

const actorColumn = (role) => {
  if (role === "tenant") return "tenant_id";
  if (role === "landlord") return "landlord_id";
  throw new AppError(403, "FORBIDDEN", "Операция недоступна.");
};

async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* Сохраняем исходную ошибку. */ }
    throw error;
  } finally {
    client.release();
  }
}

// Операции с заявками одного объекта выполняются последовательно внутри транзакции.
const lockProperty = (client, propertyId) =>
  client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))", [propertyId]);

async function findForActor(db, id, actor) {
  const { rows } = await db.query(
    `SELECT ${fields} FROM rentals WHERE id = $1 AND ${actorColumn(actor.role)} = $2`,
    [id, actor.userId],
  );
  return rows[0] || null;
}

export function createRentalModel(pool) {
  return {
    async listForActor(actor) {
      const { rows } = await pool.query(
        `SELECT ${fields} FROM rentals WHERE ${actorColumn(actor.role)} = $1
         ORDER BY created_at DESC, id ASC`,
        [actor.userId],
      );
      return rows;
    },

    findForActor: (id, actor) => findForActor(pool, id, actor),

    async hasApproved(propertyId) {
      const { rows } = await pool.query(
        "SELECT EXISTS(SELECT 1 FROM rentals WHERE property_id = $1 AND status = 'approved') AS approved",
        [propertyId],
      );
      return rows[0].approved;
    },

    async create({ property, tenant, message }) {
      return transaction(pool, async (client) => {
        await lockProperty(client, property.id);
        const { rows: [state] } = await client.query(
          `SELECT
             EXISTS(SELECT 1 FROM rentals WHERE property_id = $1 AND status = 'approved') AS approved,
             EXISTS(SELECT 1 FROM rentals WHERE property_id = $1 AND tenant_id = $2
                    AND status = 'pending') AS pending`,
          [property.id, tenant.id],
        );
        if (state.approved) throw alreadyApproved();
        if (state.pending) throw duplicateRental();

        const { rows } = await client.query(
          `INSERT INTO rentals (
             property_id, tenant_id, landlord_id, tenant_name, property_title,
             property_location, monthly_rent, message
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING ${fields}`,
          [property.id, tenant.id, property.ownerId, tenant.name, property.title,
            property.location, property.monthlyRent, message],
        );
        return rows[0];
      });
    },

    async changeStatus(id, actor, status) {
      assertStatusPermission(actor.role, status);
      return transaction(pool, async (client) => {
        const beforeLock = await findForActor(client, id, actor);
        if (!beforeLock) throw rentalNotFound();

        await lockProperty(client, beforeLock.propertyId);
        const rental = await findForActor(client, id, actor);
        if (!rental) throw rentalNotFound();
        if (rental.status !== "pending") throw alreadyDecided();

        if (status === "approved") {
          const { rows } = await client.query(
            "SELECT EXISTS(SELECT 1 FROM rentals WHERE property_id = $1 AND status = 'approved') AS approved",
            [rental.propertyId],
          );
          if (rows[0].approved) throw alreadyApproved();
        }

        const { rows } = await client.query(
          `UPDATE rentals SET status = $3, decision_reason = NULL, updated_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND ${actorColumn(actor.role)} = $2 AND status = 'pending'
           RETURNING ${fields}`,
          [id, actor.userId, status],
        );
        if (!rows[0]) throw alreadyDecided();

        if (status === "approved") {
          // Одновременно закрываем остальные ожидающие заявки; одобрение атомарно внутри rentals_db.
          await client.query(
            `UPDATE rentals SET status = 'rejected', decision_reason = 'another_approved',
               updated_at = CURRENT_TIMESTAMP
             WHERE property_id = $1 AND id <> $2 AND status = 'pending'`,
            [rental.propertyId, id],
          );
        }
        return rows[0];
      });
    },
  };
}
