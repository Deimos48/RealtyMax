import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.js";

// Один сценарий для теста HTTP-контрактов и интеграционного теста с PostgreSQL.
export async function exerciseUserApi({ model, checkDatabase, email }) {
  const app = createApp({
    model,
    checkDatabase,
    config: { jwtSecret: randomBytes(32).toString("hex"), cookieSecure: false },
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/users`;

  async function request(method, path, body, cookie) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = response.status === 204 ? null : await response.json();
    return { status: response.status, data, cookie: response.headers.get("set-cookie") };
  }

  const password = "ExamplePass123!";
  const registration = { name: "Тестовый арендатор", email, password, role: "tenant" };
  const publicProfile = (data) => {
    assert.ok(data.user.id);
    assert.equal(data.user.email, email);
    assert.equal(data.user.role, "tenant");
    assert.ok(!Object.hasOwn(data.user, "password"));
    assert.ok(!Object.hasOwn(data.user, "passwordHash"));
    assert.ok(!Object.hasOwn(data.user, "password_hash"));
    return data.user;
  };

  try {
    assert.equal((await request("GET", "/health")).status, 200);
    assert.equal((await request("GET", "/me")).status, 401);
    assert.equal((await request("POST", "/register", { ...registration, role: "invalid" })).status, 400);

    const registered = await request("POST", "/register", registration);
    assert.equal(registered.status, 201);
    const user = publicProfile(registered.data);
    assert.match(registered.cookie, /HttpOnly/i);
    assert.match(registered.cookie, /SameSite=Strict/i);
    assert.match(registered.cookie, /Path=\/api(?:;|$)/i);
    const cookie = registered.cookie.split(";")[0];

    const duplicate = await request("POST", "/register", { ...registration, email: email.toUpperCase() });
    assert.equal(duplicate.status, 409);
    assert.equal((await request("POST", "/login", { email, password: "incorrectPassword" })).status, 401);

    const current = await request("GET", "/me", undefined, cookie);
    assert.equal(current.status, 200);
    assert.equal(publicProfile(current.data).id, user.id);

    assert.equal((await request("PATCH", "/me", { name: "Другой пользователь" })).status, 401);
    assert.equal((await request("PATCH", "/me", { role: "landlord" }, cookie)).status, 400);
    const updated = await request("PATCH", "/me", { name: "Обновлённое имя", avatar: null }, cookie);
    assert.equal(updated.status, 200);
    assert.equal(publicProfile(updated.data).name, "Обновлённое имя");

    const login = await request("POST", "/login", { email, password });
    assert.equal(login.status, 200);
    assert.equal(publicProfile(login.data).name, "Обновлённое имя");
    const loggedInCookie = login.cookie.split(";")[0];

    const logout = await request("POST", "/logout", {}, loggedInCookie);
    assert.equal(logout.status, 204);
    assert.match(logout.cookie, /^realtymax_session=;/);
    assert.equal((await request("GET", "/me")).status, 401);

    return user.id;
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}
