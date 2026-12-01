import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { AppError } from "../src/errors.js";
import { inProcessRequest } from "./inProcessRequest.js";
import { createFixtures } from "./helpers.js";

export async function exerciseRentalApi({
  model, checkDatabase, fixtures = createFixtures(), useInProcess = false,
}) {
  const jwtSecret = randomBytes(32).toString("hex");
  const tokens = new Map(fixtures.users.map((user) => [jwt.sign({ role: user.role }, jwtSecret, {
    algorithm: "HS256", subject: user.id, issuer: "realtymax-user-service",
    audience: "realtymax-api", expiresIn: 3600,
  }), user]));
  const cookie = (user) => "realtymax_session=" +
    [...tokens.entries()].find(([, actor]) => actor.id === user.id)[0];
  const { landlord, otherLandlord, tenantA, tenantB, tenantC, main, secondary, demo, archived } = fixtures;
  let upstreamUnavailable = false;
  const clients = {
    async getUser(token) {
      return tokens.get(token);
    },
    async getProperty(id, token) {
      if (upstreamUnavailable) throw new AppError(503, "DEPENDENCY_UNAVAILABLE", "Сервис недоступен.");
      const property = fixtures.properties.find((item) => item.id === id);
      if (!property || (property.status !== "published" && property.ownerId !== tokens.get(token).id)) return null;
      return { ...property };
    },
  };
  const app = createApp({ model, clients, checkDatabase, config: { jwtSecret } });
  let server;
  let base;
  if (!useInProcess) {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}/api/rentals`;
  }

  async function request(method, path, body, actor) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (actor) headers.Cookie = cookie(actor);
    if (useInProcess) return inProcessRequest(app, method, "/api/rentals" + path, headers, body);
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    return { status: response.status, data: await response.json() };
  }
  const apply = (property, actor, message) => request("POST", "", { propertyId: property.id, message }, actor);
  const decide = (id, status, actor) => request("PATCH", "/" + id + "/status", { status }, actor);
  const my = (actor) => request("GET", "/my", undefined, actor);
  const incoming = (actor) => request("GET", "/incoming", undefined, actor);
  const availability = (property) => request("GET", "/availability/" + property.id);

  try {
    assert.equal((await request("GET", "/health")).data.database, "ok");
    assert.deepEqual((await availability(main)).data, { hasApproved: false });
    assert.equal((await my()).status, 401);
    assert.equal((await my(landlord)).status, 403);
    assert.equal((await incoming(tenantA)).status, 403);
    assert.equal((await apply(main)).status, 401);
    assert.equal((await apply(main, landlord)).status, 403);
    assert.equal((await request("POST", "", { propertyId: main.id, landlordId: otherLandlord.id }, tenantA)).status, 400);
    assert.equal((await apply(demo, tenantA)).status, 409);
    assert.equal((await apply(archived, tenantA)).status, 404);
    assert.equal((await apply({ id: randomUUID() }, tenantA)).status, 404);
    upstreamUnavailable = true;
    assert.equal((await apply(main, tenantA)).status, 503);
    upstreamUnavailable = false;

    const first = await apply(main, tenantA, "Хочу снять на длительный срок.");
    assert.equal(first.status, 201);
    const firstRental = first.data.rental;
    assert.equal(firstRental.status, "pending");
    assert.equal(firstRental.tenantId, tenantA.id);
    assert.equal(firstRental.landlordId, landlord.id);
    assert.equal(firstRental.propertyId, main.id);
    assert.equal(firstRental.tenantName, tenantA.name);
    assert.equal(firstRental.monthlyRent, 65000);
    assert.equal(firstRental.message, "Хочу снять на длительный срок.");
    assert.ok(!Object.hasOwn(firstRental, "email"));
    assert.equal((await apply(main, tenantA)).data.error, "ACTIVE_RENTAL_EXISTS");

    const second = await apply(main, tenantB);
    assert.equal(second.status, 201);
    const secondId = second.data.rental.id;
    const third = await apply(main, tenantC);
    assert.equal(third.status, 201);
    const thirdId = third.data.rental.id;
    assert.equal((await decide(thirdId, "cancelled", tenantC)).data.rental.status, "cancelled");
    assert.equal((await decide(firstRental.id, "cancelled", tenantB)).status, 404);
    assert.equal((await decide(firstRental.id, "approved", tenantA)).status, 403);
    assert.equal((await decide(firstRental.id, "cancelled", landlord)).status, 403);
    assert.equal((await decide(firstRental.id, "approved", otherLandlord)).status, 404);
    assert.equal((await decide(firstRental.id, "rejected", otherLandlord)).status, 404);
    assert.equal((await my(tenantA)).data.rentals.length, 1);
    assert.deepEqual((await incoming(otherLandlord)).data.rentals, []);
    assert.equal((await incoming(landlord)).data.rentals.length, 3);

    // Снятое с публикации объявление нельзя одобрить; затем восстанавливаем публикацию.
    main.status = "archived";
    assert.equal((await decide(firstRental.id, "approved", landlord)).data.error, "PROPERTY_UNAVAILABLE");
    assert.equal((await my(tenantA)).data.rentals[0].status, "pending");
    main.status = "published";

    const other = await apply(secondary, tenantA);
    assert.equal(other.status, 201);
    assert.equal((await decide(other.data.rental.id, "rejected", landlord)).data.rental.status, "rejected");
    const retried = await apply(secondary, tenantA);
    assert.equal(retried.status, 201);
    assert.equal((await decide(retried.data.rental.id, "cancelled", tenantA)).status, 200);

    // Изменение стоимости объявления не изменяет условия ранее поданной заявки.
    main.monthlyRent = 80000;
    const result = await decide(firstRental.id, "approved", landlord);
    assert.equal(result.status, 200);
    assert.equal(result.data.rental.status, "approved");
    assert.equal(result.data.rental.monthlyRent, 65000);
    const competitor = (await my(tenantB)).data.rentals.find((item) => item.id === secondId);
    assert.equal(competitor.status, "rejected");
    assert.equal(competitor.decisionReason, "another_approved");
    assert.equal((await my(tenantC)).data.rentals.find((item) => item.id === thirdId).status, "cancelled");
    assert.deepEqual((await availability(main)).data, { hasApproved: true });
    assert.equal((await apply(main, tenantC)).data.error, "PROPERTY_ALREADY_APPROVED");
    assert.equal((await decide(secondId, "approved", landlord)).status, 409);
    assert.equal((await decide(firstRental.id, "cancelled", tenantA)).status, 409);
    return { approvedId: firstRental.id, rejectedId: secondId };
  } finally {
    if (server) {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
}
