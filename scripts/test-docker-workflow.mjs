import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

// Этот тест создаёт учебные записи. Запускается только на изолированном тестовом стенде.
if (process.env.REALTYMAX_E2E_TEST !== "1") {
  throw new Error("Запускайте тест только на отдельном стенде с REALTYMAX_E2E_TEST=1.");
}
const base = new URL(process.env.REALTYMAX_TEST_URL || "http://127.0.0.1:8080");
if (base.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) ||
    base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
  throw new Error("REALTYMAX_TEST_URL должен указывать на локальный тестовый gateway.");
}

async function request(method, path, body, session, timeout = 10000) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (session) headers.Cookie = session;
  const response = await fetch(new URL(path, base), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });
  return {
    status: response.status,
    data: response.status === 204 ? null : await response.json(),
    cache: response.headers.get("x-cache"),
    cookies: response.headers.getSetCookie(),
  };
}

async function waitForServices() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const [user, property, rental] = await Promise.all([
        request("GET", "/api/users/health", undefined, undefined, 3000),
        request("GET", "/api/properties/health", undefined, undefined, 3000),
        request("GET", "/api/rentals/health", undefined, undefined, 3000),
      ]);
      if ([user, property, rental].every((item) => item.status === 200 && item.data.database === "ok") &&
          property.data.cache === "ok") return;
    } catch {
      // Gateway и Redis могут ещё запускаться.
    }
    await delay(2000);
  }
  throw new Error("Сервисы или Redis не стали доступны за отведённое время.");
}

const runId = randomUUID();
const password = randomBytes(18).toString("hex");
const location = "Тестовый район CI " + runId;
const catalogPath = "/api/properties?location=" + encodeURIComponent(location);

async function register(role, suffix, name) {
  const response = await request("POST", "/api/users/register", {
    name, email: `${suffix}-${runId}@example.test`, password, role,
  });
  assert.equal(response.status, 201);
  assert.equal(response.data.user.role, role);
  assert.ok(!Object.hasOwn(response.data.user, "passwordHash"));
  const cookie = response.cookies.find((value) => value.startsWith("realtymax_session="));
  assert.ok(cookie, "User Service did not issue a session cookie");
  assert.match(cookie, /HttpOnly/i);
  return { user: response.data.user, session: cookie.split(";")[0] };
}

await waitForServices();
const page = await fetch(base, { signal: AbortSignal.timeout(10000) });
assert.equal(page.status, 200);
assert.match(await page.text(), /RealtyMax/);
console.log("Gateway, PostgreSQL, Redis and all three services are ready.");

const landlord = await register("landlord", "owner", "Тестовый арендодатель");
const tenantA = await register("tenant", "tenant-a", "Первый арендатор");
const tenantB = await register("tenant", "tenant-b", "Второй арендатор");
assert.equal((await request("GET", "/api/users/me", undefined, landlord.session)).data.user.id, landlord.user.id);

const empty = await request("GET", catalogPath);
assert.equal(empty.status, 200);
assert.deepEqual(empty.data.properties, []);
assert.equal(empty.cache, "MISS");
assert.equal((await request("GET", catalogPath)).cache, "HIT");

const created = await request("POST", "/api/properties", {
  title: "Тестовая квартира CI",
  location,
  type: "Квартира",
  monthlyRent: 65000,
  rooms: 2,
  bathrooms: 1,
  area: 45.5,
  description: "Демонстрационное объявление из интеграционного теста.",
}, landlord.session);
assert.equal(created.status, 201);
const property = created.data.property;
assert.equal(property.ownerId, landlord.user.id);
const listed = await request("GET", catalogPath);
assert.equal(listed.status, 200);
assert.equal(listed.cache, "MISS");
assert.equal(listed.data.properties[0].id, property.id);
assert.equal((await request("GET", catalogPath)).cache, "HIT");
assert.equal((await request("GET", "/api/properties/" + property.id)).data.property.id, property.id);
assert.equal((await request("GET", "/internal/properties/" + property.id, undefined, tenantA.session)).status, 404);
console.log("Registration, property publication, filtering and Redis invalidation passed.");

const availabilityPath = "/api/rentals/availability/" + property.id;
assert.deepEqual((await request("GET", availabilityPath)).data, { hasApproved: false });
const first = await request("POST", "/api/rentals", { propertyId: property.id, message: "Тестовая заявка." }, tenantA.session);
assert.equal(first.status, 201);
assert.equal(first.data.rental.status, "pending");
assert.equal(first.data.rental.tenantId, tenantA.user.id);
assert.equal(first.data.rental.landlordId, landlord.user.id);
assert.equal(first.data.rental.monthlyRent, 65000);
assert.equal((await request("POST", "/api/rentals", { propertyId: property.id }, tenantA.session)).status, 409);

const second = await request("POST", "/api/rentals", { propertyId: property.id }, tenantB.session);
assert.equal(second.status, 201);
const incoming = await request("GET", "/api/rentals/incoming", undefined, landlord.session);
assert.equal(incoming.status, 200);
assert.equal(incoming.data.rentals.length, 2);

const edited = await request("PATCH", "/api/properties/" + property.id, { monthlyRent: 80000 }, landlord.session);
assert.equal(edited.status, 200);
assert.equal(edited.data.property.monthlyRent, 80000);
const approved = await request("PATCH", "/api/rentals/" + first.data.rental.id + "/status",
  { status: "approved" }, landlord.session);
assert.equal(approved.status, 200);
assert.equal(approved.data.rental.status, "approved");
assert.equal(approved.data.rental.monthlyRent, 65000);
const myA = await request("GET", "/api/rentals/my", undefined, tenantA.session);
const myB = await request("GET", "/api/rentals/my", undefined, tenantB.session);
assert.equal(myA.data.rentals[0].status, "approved");
assert.equal(myB.data.rentals[0].status, "rejected");
assert.equal(myB.data.rentals[0].decisionReason, "another_approved");
assert.deepEqual((await request("GET", availabilityPath)).data, { hasApproved: true });

assert.equal((await request("PATCH", "/api/properties/" + property.id, { status: "archived" }, landlord.session)).status, 200);
assert.equal((await request("GET", "/api/properties/" + property.id)).status, 404);
assert.deepEqual((await request("GET", catalogPath)).data.properties, []);
assert.equal((await request("GET", "/api/rentals/my", undefined, tenantA.session)).data.rentals[0].status, "approved");
console.log("Full Docker workflow passed: registration, search, rental applications, approval and archiving.");
