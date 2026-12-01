import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readConfig } from "../src/config.js";
import { validateNewRental, validateStatusChange, validateId, assertStatusPermission } from "../src/validation.js";
import { createRentalModel } from "../src/models/rentalModel.js";
import { createRentalController } from "../src/controllers/rentalController.js";
import { createServiceClients } from "../src/serviceClients.js";
import { createFixtures, createMemoryRentalModel } from "./helpers.js";

test("Создание заявки принимает только UUID объекта и необязательное сообщение", () => {
  const id = randomUUID();
  assert.deepEqual(validateNewRental({ propertyId: id.toUpperCase(), message: "  Добрый день!  " }), {
    propertyId: id, message: "Добрый день!",
  });
  assert.deepEqual(validateNewRental({ propertyId: id }), { propertyId: id, message: "" });
  assert.throws(() => validateNewRental({ propertyId: id, landlordId: randomUUID() }), { status: 400 });
  assert.throws(() => validateNewRental({ propertyId: id, monthlyRent: 1 }), { status: 400 });
  assert.throws(() => validateNewRental({ propertyId: id, message: "a".repeat(1001) }), { status: 400 });
  assert.throws(() => validateId("123"), { status: 400 });
});

test("Переходы по ролям ограничены отменой, одобрением и отклонением", () => {
  assert.equal(validateStatusChange({ status: "approved" }), "approved");
  assert.equal(validateStatusChange({ status: "cancelled" }), "cancelled");
  assert.throws(() => validateStatusChange({ status: "pending" }), { status: 400 });
  assert.throws(() => validateStatusChange({ status: "approved", tenantId: randomUUID() }), { status: 400 });
  assert.doesNotThrow(() => assertStatusPermission("tenant", "cancelled"));
  assert.doesNotThrow(() => assertStatusPermission("landlord", "approved"));
  assert.doesNotThrow(() => assertStatusPermission("landlord", "rejected"));
  assert.throws(() => assertStatusPermission("tenant", "approved"), { status: 403 });
  assert.throws(() => assertStatusPermission("landlord", "cancelled"), { status: 403 });
});

test("Конфигурация использует отдельную базу и фиксированные адреса внутренних сервисов", () => {
  const env = { JWT_SECRET: "a".repeat(64), DB_PASSWORD: "test" };
  const config = readConfig({
    ...env, USER_SERVICE_URL: "http://user-service:4001", PROPERTY_SERVICE_URL: "http://property-service:4002",
  });
  assert.equal(config.port, 4003);
  assert.equal(config.database.database, "rentals_db");
  assert.equal(config.database.user, "rentals_app");
  assert.equal(config.userServiceUrl, "http://user-service:4001");
  assert.equal(config.propertyServiceUrl, "http://property-service:4002");
  assert.throws(() => readConfig({ ...env, USER_SERVICE_URL: "file:///test" }));
  assert.throws(() => readConfig({ ...env, PROPERTY_SERVICE_URL: "http://property-service/api" }));
});

test("Межсервисный REST-клиент получает профиль и актуальные условия объекта", async () => {
  const fixtures = createFixtures();
  const calls = [];
  const config = { userServiceUrl: "http://user-service:4001", propertyServiceUrl: "http://property-service:4002" };
  const clients = createServiceClients(config, async (url, options) => {
    calls.push({ url, options });
    const data = url.hostname === "user-service"
      ? { user: { ...fixtures.tenantA, email: "private@example.test" } }
      : { property: fixtures.main };
    return new Response(JSON.stringify(data), { status: 200 });
  });
  assert.deepEqual(await clients.getUser("test-session"), fixtures.tenantA);
  assert.deepEqual(await clients.getProperty(fixtures.main.id, "test-session"), fixtures.main);
  assert.deepEqual(calls.map(({ url }) => url.toString()), [
    "http://user-service:4001/api/users/me",
    "http://property-service:4002/internal/properties/" + fixtures.main.id,
  ]);
  assert.ok(calls.every(({ options }) => options.headers.Cookie === "realtymax_session=test-session" &&
    options.method === "GET" && options.redirect === "error"));
  const missing = createServiceClients(config, async () => new Response(null, { status: 404 }));
  assert.equal(await missing.getProperty(fixtures.main.id, "test-session"), null);
  const expired = createServiceClients(config, async () => new Response(null, { status: 401 }));
  await assert.rejects(expired.getUser("test-session"), { status: 401 });
  const offline = createServiceClients(config, async () => { throw new Error("offline"); });
  await assert.rejects(offline.getProperty(fixtures.main.id, "test-session"), { status: 503 });
  const invalid = createServiceClients(config, async () => new Response(JSON.stringify({ property: {} })));
  await assert.rejects(invalid.getProperty(fixtures.main.id, "test-session"), { status: 503 });
});

function fakePool(handler) {
  const calls = [];
  const query = async (sql, params = []) => {
    calls.push({ sql, params });
    return handler(sql, params);
  };
  const pool = {
    query,
    async connect() {
      return { query, release() { calls.push({ sql: "RELEASE", params: [] }); } };
    },
  };
  return { pool, calls };
}

test("Создание заявки выполняется в транзакции с блокировкой объекта и серверными данными", async () => {
  const { main: property, tenantA: tenant } = createFixtures();
  const row = { id: randomUUID(), propertyId: property.id, status: "pending" };
  const { pool, calls } = fakePool((sql) => {
    if (sql.includes("AS pending")) return { rows: [{ approved: false, pending: false }] };
    if (sql.includes("INSERT INTO rentals")) return { rows: [row] };
    return { rows: [] };
  });
  assert.equal(await createRentalModel(pool).create({ property, tenant, message: "Условия" }), row);
  assert.equal(calls[0].sql, "BEGIN");
  assert.match(calls[1].sql, /pg_advisory_xact_lock/);
  assert.deepEqual(calls[1].params, [property.id]);
  const insert = calls.find(({ sql }) => sql.includes("INSERT INTO rentals"));
  assert.deepEqual(insert.params, [
    property.id, tenant.id, property.ownerId, tenant.name, property.title, property.location,
    property.monthlyRent, "Условия",
  ]);
  assert.deepEqual(calls.slice(-2).map(({ sql }) => sql), ["COMMIT", "RELEASE"]);
});

test("Повторная заявка и уже одобренный объект отклоняются с rollback", async () => {
  const { main: property, tenantA: tenant } = createFixtures();
  for (const state of [{ approved: false, pending: true }, { approved: true, pending: false }]) {
    const { pool, calls } = fakePool((sql) => sql.includes("AS pending") ? { rows: [state] } : { rows: [] });
    await assert.rejects(createRentalModel(pool).create({ property, tenant, message: "" }), {
      status: 409, code: state.approved ? "PROPERTY_ALREADY_APPROVED" : "ACTIVE_RENTAL_EXISTS",
    });
    assert.ok(!calls.some(({ sql }) => sql.includes("INSERT INTO rentals")));
    assert.deepEqual(calls.slice(-2).map(({ sql }) => sql), ["ROLLBACK", "RELEASE"]);
  }
});

test("Одобрение ограничено владельцем и закрывает конкурирующие заявки в одной транзакции", async () => {
  const fixtures = createFixtures();
  const rental = { id: randomUUID(), propertyId: fixtures.main.id, status: "pending" };
  const actor = { userId: fixtures.landlord.id, role: "landlord" };
  const approved = { ...rental, status: "approved" };
  const { pool, calls } = fakePool((sql) => {
    if (sql.includes("FROM rentals WHERE id = $1")) return { rows: [rental] };
    if (sql.includes("AS approved")) return { rows: [{ approved: false }] };
    if (sql.includes("RETURNING")) return { rows: [approved] };
    return { rows: [] };
  });
  const result = await createRentalModel(pool).changeStatus(rental.id, actor, "approved");
  assert.equal(result.status, "approved");
  assert.equal(calls.filter(({ sql }) => sql.includes("FROM rentals WHERE id = $1 AND landlord_id = $2")).length, 2);
  assert.match(calls[2].sql, /pg_advisory_xact_lock/);
  const ownUpdate = calls.find(({ sql }) => sql.includes("RETURNING"));
  assert.match(ownUpdate.sql, /WHERE id = \$1 AND landlord_id = \$2 AND status = 'pending'/);
  assert.deepEqual(ownUpdate.params, [rental.id, actor.userId, "approved"]);
  const others = calls.find(({ sql }) => sql.includes("another_approved"));
  assert.deepEqual(others.params, [rental.propertyId, rental.id]);
  assert.deepEqual(calls.slice(-2).map(({ sql }) => sql), ["COMMIT", "RELEASE"]);
});

test("Список фильтруется по роли, а отмена и повторная обработка защищены статусом", async () => {
  const fixtures = createFixtures();
  const id = randomUUID();
  const { pool, calls } = fakePool((sql) => sql.includes("FROM rentals WHERE id = $1")
    ? { rows: [{ id, propertyId: fixtures.main.id, status: "approved" }] } : { rows: [] });
  const model = createRentalModel(pool);
  await model.listForActor({ userId: fixtures.tenantA.id, role: "tenant" });
  assert.match(calls[0].sql, /WHERE tenant_id = \$1/);
  await model.listForActor({ userId: fixtures.landlord.id, role: "landlord" });
  assert.match(calls[1].sql, /WHERE landlord_id = \$1/);
  await assert.rejects(model.changeStatus(id, { userId: fixtures.tenantA.id, role: "tenant" }, "cancelled"), {
    status: 409, code: "ALREADY_DECIDED",
  });
  assert.deepEqual(calls.slice(-2).map(({ sql }) => sql), ["ROLLBACK", "RELEASE"]);
});

test("Контроллер проверяет реальные данные пользователя и объявления перед записью и одобрением", async () => {
  const { main, demo, tenantA, landlord } = createFixtures();
  let property = main;
  const clients = { async getUser() { return tenantA; }, async getProperty() { return property; } };
  const controller = createRentalController(createMemoryRentalModel(), clients);
  const response = () => ({
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(data) { this.data = data; return this; },
  });
  const tenant = { userId: tenantA.id, role: "tenant", token: "test-session" };
  const owner = { userId: landlord.id, role: "landlord", token: "test-session" };
  property = demo;
  await assert.rejects(controller.create({ auth: tenant, body: { propertyId: demo.id } }, response()), {
    status: 409, code: "DEMO_PROPERTY",
  });
  property = main;
  const created = response();
  await controller.create({ auth: tenant, body: { propertyId: main.id } }, created);
  assert.equal(created.statusCode, 201);
  assert.equal(created.data.rental.monthlyRent, main.monthlyRent);
  assert.equal(created.data.rental.landlordId, landlord.id);
  const params = { id: created.data.rental.id };
  property = { ...main, status: "archived" };
  await assert.rejects(controller.changeStatus({ auth: owner, params, body: { status: "approved" } }, response()), {
    status: 409, code: "PROPERTY_UNAVAILABLE",
  });
  property = main;
  const decided = response();
  await controller.changeStatus({ auth: owner, params, body: { status: "approved" } }, decided);
  assert.equal(decided.data.rental.status, "approved");
});
