import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createApp as createUserApp } from "../services/user-service/src/app.js";
import { createMemoryUserModel } from "../services/user-service/test/helpers.js";
import { createApp as createPropertyApp } from "../services/property-service/src/app.js";
import { createCatalogCache } from "../services/property-service/src/cache.js";
import { MemoryRedis, createMemoryPropertyModel, exampleProperty } from "../services/property-service/test/helpers.js";
import { createApp as createRentalApp } from "../services/rental-service/src/app.js";
import { createServiceClients } from "../services/rental-service/src/serviceClients.js";
import { createMemoryRentalModel } from "../services/rental-service/test/helpers.js";
import { inProcessRequest } from "../services/rental-service/test/inProcessRequest.js";

// Сквозной тест настоящих Express-маршрутов и межсервисных REST-контрактов.
// Только тестовые хранилища в памяти; данные запущенного приложения не затрагиваются.
const jwtSecret = randomBytes(32).toString("hex");
const checkDatabase = async () => {};
const userApp = createUserApp({
  model: createMemoryUserModel(), checkDatabase, config: { jwtSecret, cookieSecure: false },
});
const propertyApp = createPropertyApp({
  model: createMemoryPropertyModel(), cache: createCatalogCache(new MemoryRedis()),
  checkDatabase, config: { jwtSecret },
});
const calls = [];
const clients = createServiceClients({
  userServiceUrl: "http://user-service:4001",
  propertyServiceUrl: "http://property-service:4002",
}, async (url, options) => {
  const app = url.hostname === "user-service" ? userApp : propertyApp;
  calls.push(url.pathname);
  const response = await inProcessRequest(app, options.method, url.pathname + url.search, options.headers);
  return new Response(JSON.stringify(response.data), { status: response.status });
});
const rentalApp = createRentalApp({ model: createMemoryRentalModel(), clients, checkDatabase, config: { jwtSecret } });

async function request(app, method, path, body, session) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (session) headers.Cookie = session;
  return inProcessRequest(app, method, path, headers, body);
}

async function register(role, name, email) {
  const response = await request(userApp, "POST", "/api/users/register", {
    role, name, email, password: "ExamplePassword123!",
  });
  assert.equal(response.status, 201);
  return { user: response.data.user, session: response.cookies[0].split(";")[0] };
}

const landlord = await register("landlord", "Тестовый владелец", "landlord@example.test");
const tenantA = await register("tenant", "Тестовый арендатор", "tenant-a@example.test");
const tenantB = await register("tenant", "Другой арендатор", "tenant-b@example.test");
const created = await request(propertyApp, "POST", "/api/properties", exampleProperty, landlord.session);
assert.equal(created.status, 201);
const property = created.data.property;
assert.equal(property.ownerId, landlord.user.id);
assert.equal((await request(propertyApp, "GET", "/api/properties")).data.properties[0].id, property.id);
assert.equal((await request(propertyApp, "GET", "/internal/properties/" + property.id)).status, 401);

const first = await request(rentalApp, "POST", "/api/rentals", {
  propertyId: property.id, message: "Тестовая заявка",
}, tenantA.session);
const second = await request(rentalApp, "POST", "/api/rentals", {
  propertyId: property.id,
}, tenantB.session);
assert.equal(first.status, 201);
assert.equal(second.status, 201);
assert.equal(first.data.rental.tenantId, tenantA.user.id);
assert.equal(first.data.rental.landlordId, landlord.user.id);
assert.equal(first.data.rental.tenantName, tenantA.user.name);
assert.ok(!Object.hasOwn(first.data.rental, "email"));
assert.deepEqual((await request(rentalApp, "GET", "/api/rentals/availability/" + property.id)).data, { hasApproved: false });
assert.equal((await request(rentalApp, "GET", "/api/rentals/incoming", undefined, landlord.session)).data.rentals.length, 2);

// Условия заявки сохраняются независимо от последующего изменения цены объявления.
assert.equal((await request(propertyApp, "PATCH", "/api/properties/" + property.id, {
  monthlyRent: 80000,
}, landlord.session)).status, 200);
const approval = await request(rentalApp, "PATCH", "/api/rentals/" + first.data.rental.id + "/status",
  { status: "approved" }, landlord.session);
assert.equal(approval.status, 200);
assert.equal(approval.data.rental.monthlyRent, exampleProperty.monthlyRent);
assert.equal((await request(rentalApp, "GET", "/api/rentals/my", undefined, tenantA.session)).data.rentals[0].status, "approved");
const rejected = (await request(rentalApp, "GET", "/api/rentals/my", undefined, tenantB.session)).data.rentals[0];
assert.equal(rejected.status, "rejected");
assert.equal(rejected.decisionReason, "another_approved");
assert.deepEqual((await request(rentalApp, "GET", "/api/rentals/availability/" + property.id)).data, { hasApproved: true });
assert.equal((await request(rentalApp, "POST", "/api/rentals", { propertyId: property.id }, tenantB.session)).status, 409);

assert.equal((await request(propertyApp, "PATCH", "/api/properties/" + property.id,
  { status: "archived" }, landlord.session)).status, 200);
assert.equal((await request(propertyApp, "GET", "/api/properties/" + property.id)).status, 404);
assert.equal((await request(propertyApp, "GET", "/internal/properties/" + property.id, undefined, tenantA.session)).status, 404);
assert.equal((await request(propertyApp, "GET", "/internal/properties/" + property.id, undefined, landlord.session)).data.property.status, "archived");
assert.equal((await request(rentalApp, "GET", "/api/rentals/my", undefined, tenantA.session)).data.rentals[0].status, "approved");
assert.ok(calls.includes("/api/users/me"));
assert.ok(calls.includes("/internal/properties/" + property.id));
console.log("Сквозной сценарий с тестовыми хранилищами пройден: регистрация, публикация, заявки, одобрение и архивирование.");
