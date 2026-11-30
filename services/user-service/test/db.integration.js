import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readConfig } from "../src/config.js";
import { createDatabase, initializeDatabase } from "../src/db.js";
import { createUserModel } from "../src/models/userModel.js";
import { exerciseUserApi } from "./scenario.js";
import { verifyPassword } from "../src/security/password.js";

test("Интеграция User Service с PostgreSQL", async () => {
  const pool = createDatabase(readConfig().database);
  const email = `test-${randomUUID()}@example.test`;

  try {
    await initializeDatabase(pool);
    const id = await exerciseUserApi({
      model: createUserModel(pool),
      checkDatabase: () => pool.query("SELECT 1 FROM users LIMIT 1"),
      email,
    });

    const { rows } = await pool.query(
      "SELECT id, name, email, role, password_hash FROM users WHERE email = $1",
      [email],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, id);
    assert.equal(rows[0].name, "Обновлённое имя");
    assert.equal(rows[0].role, "tenant");
    assert.notEqual(rows[0].password_hash, "ExamplePass123!");
    assert.equal(await verifyPassword("ExamplePass123!", rows[0].password_hash), true);
  } finally {
    try {
      // Удаляем только временную тестовую учётную запись.
      await pool.query("DELETE FROM users WHERE email = $1", [email]);
    } finally {
      await pool.end();
    }
  }
});
