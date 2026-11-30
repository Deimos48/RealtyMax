import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { exampleProperty } from "./helpers.js";
import { inProcessRequest } from "./inProcessRequest.js";

export async function exercisePropertyApi({
  model, cache, checkDatabase, ownerId = randomUUID(), useInProcess = false,
}) {
  const jwtSecret = randomBytes(32).toString("hex");
  const cookie = (userId, role) => "realtymax_session=" + jwt.sign({ role }, jwtSecret, {
    algorithm: "HS256", subject: userId, issuer: "realtymax-user-service",
    audience: "realtymax-api", expiresIn: 3600,
  });
  const landlordCookie = cookie(ownerId, "landlord");
  const otherLandlordCookie = cookie(randomUUID(), "landlord");
  const tenantCookie = cookie(randomUUID(), "tenant");
  const app = createApp({ model, cache, checkDatabase, config: { jwtSecret } });
  let server;
  let base;
  if (!useInProcess) {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}/api/properties`;
  }

  async function request(method, path, body, session) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (session) headers.Cookie = session;
    if (useInProcess) return inProcessRequest(app, method, "/api/properties" + path, headers, body);
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    return { status: response.status, data: await response.json(), cache: response.headers.get("x-cache") };
  }

  const location = "Тестовый район " + randomUUID();
  const data = { ...exampleProperty, location };
  const query = "?location=" + encodeURIComponent(location);
  try {
    assert.equal((await request("GET", "/health")).data.database, "ok");
    assert.equal((await request("GET", "/my")).status, 401);
    assert.equal((await request("GET", "/my", undefined, tenantCookie)).status, 403);
    assert.equal((await request("POST", "", data)).status, 401);
    assert.equal((await request("POST", "", data, tenantCookie)).status, 403);

    const first = await request("GET", query);
    assert.equal(first.status, 200);
    assert.deepEqual(first.data.properties, []);
    assert.equal(first.cache, "MISS");
    assert.equal((await request("GET", query)).cache, "HIT");

    const created = await request("POST", "", data, landlordCookie);
    assert.equal(created.status, 201);
    const property = created.data.property;
    const path = "/" + property.id;
    assert.equal(property.ownerId, ownerId);
    assert.equal(property.status, "published");
    assert.equal(property.isDemo, false);

    const listed = await request("GET", query + "&rooms=2&minRent=50000&maxRent=100000");
    assert.equal(listed.cache, "MISS");
    assert.equal(listed.data.properties.length, 1);
    assert.equal(listed.data.properties[0].id, property.id);
    assert.equal((await request("GET", query)).data.properties[0].id, property.id);
    assert.equal((await request("GET", query + "&rooms=3")).data.properties.length, 0);
    assert.equal((await request("GET", path)).cache, "MISS");
    assert.equal((await request("GET", path)).cache, "HIT");

    assert.equal((await request("GET", "/my", undefined, otherLandlordCookie)).data.properties.length, 0);
    assert.equal((await request("PATCH", path, { monthlyRent: 70000 }, otherLandlordCookie)).status, 404);
    const updated = await request("PATCH", path, { monthlyRent: 75000 }, landlordCookie);
    assert.equal(updated.status, 200);
    assert.equal(updated.data.property.monthlyRent, 75000);
    const fresh = await request("GET", path);
    assert.equal(fresh.cache, "MISS");
    assert.equal(fresh.data.property.monthlyRent, 75000);

    assert.equal((await request("PATCH", path, { status: "archived" }, landlordCookie)).status, 200);
    assert.equal((await request("GET", path)).status, 404);
    assert.deepEqual((await request("GET", query)).data.properties, []);
    const mine = await request("GET", "/my", undefined, landlordCookie);
    assert.equal(mine.status, 200);
    assert.equal(mine.data.properties.find((item) => item.id === property.id).status, "archived");
    assert.equal((await request("PATCH", path, { status: "published" }, landlordCookie)).status, 200);
    assert.equal((await request("GET", path)).status, 200);

    return property.id;
  } finally {
    if (server) {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
}
