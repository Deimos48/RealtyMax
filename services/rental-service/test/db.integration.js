import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readConfig } from "../src/config.js";
import { createDatabase, initializeDatabase } from "../src/db.js";
import { createRentalModel } from "../src/models/rentalModel.js";
import { createFixtures } from "./helpers.js";
import { exerciseRentalApi } from "./scenario.js";

test("Интеграция Rental Service с PostgreSQL и защита от одновременного одобрения", async () => {
  const pool = createDatabase(readConfig().database);
  const fixtures = createFixtures();
  const concurrentProperty = { ...fixtures.main, id: randomUUID() };
  const cleanupIds = [...fixtures.properties.map((item) => item.id), concurrentProperty.id];
  try {
    await initializeDatabase(pool);
    const model = createRentalModel(pool);
    const result = await exerciseRentalApi({
      model,
      fixtures,
      checkDatabase: () => pool.query("SELECT 1 FROM rentals LIMIT 1"),
    });
    const { rows } = await pool.query(
      "SELECT id, status, monthly_rent FROM rentals WHERE id = ANY($1::uuid[])",
      [[result.approvedId, result.rejectedId]],
    );
    assert.equal(rows.find((row) => row.id === result.approvedId).status, "approved");
    assert.equal(rows.find((row) => row.id === result.approvedId).monthly_rent, 65000);
    assert.equal(rows.find((row) => row.id === result.rejectedId).status, "rejected");

    const duplicates = await Promise.allSettled([
      model.create({ property: concurrentProperty, tenant: fixtures.tenantA, message: "" }),
      model.create({ property: concurrentProperty, tenant: fixtures.tenantA, message: "" }),
    ]);
    assert.equal(duplicates.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(duplicates.find((item) => item.status === "rejected").reason.status, 409);
    const first = duplicates.find((item) => item.status === "fulfilled").value;
    const second = await model.create({ property: concurrentProperty, tenant: fixtures.tenantB, message: "" });
    const actor = { userId: fixtures.landlord.id, role: "landlord" };
    const approvals = await Promise.allSettled([
      model.changeStatus(first.id, actor, "approved"),
      model.changeStatus(second.id, actor, "approved"),
    ]);
    assert.equal(approvals.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(approvals.find((item) => item.status === "rejected").reason.status, 409);
    const states = await pool.query("SELECT status FROM rentals WHERE property_id = $1", [concurrentProperty.id]);
    assert.deepEqual(states.rows.map(({ status }) => status).sort(), ["approved", "rejected"]);
    assert.equal(await model.hasApproved(concurrentProperty.id), true);
  } finally {
    try {
      // Затрагиваются только записи временных тестовых объявлений.
      await pool.query("DELETE FROM rentals WHERE property_id = ANY($1::uuid[])", [cleanupIds]);
    } finally {
      await pool.end();
    }
  }
});
