import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readConfig } from "../src/config.js";
import { validateRegistration, validateLogin, validateProfile } from "../src/validation.js";
import { hashPassword, verifyPassword } from "../src/security/password.js";
import { createUserModel } from "../src/models/userModel.js";
import { createUserController } from "../src/controllers/userController.js";

const registration = {
  name: "  Тестовый пользователь  ",
  email: " USER@EXAMPLE.TEST ",
  password: "ExamplePass123!",
  role: "tenant",
};

test("Регистрация проверяет и нормализует данные", () => {
  assert.deepEqual(validateRegistration(registration), {
    ...registration,
    name: "Тестовый пользователь",
    email: "user@example.test",
  });
  assert.throws(() => validateRegistration({ ...registration, role: "admin" }), { status: 400 });
  assert.throws(() => validateRegistration({ ...registration, email: "invalid" }), { status: 400 });
  assert.throws(() => validateRegistration({ ...registration, password: "short" }), { status: 400 });
  assert.throws(() => validateRegistration({ ...registration, name: " " }), { status: 400 });
  assert.equal(validateRegistration({ ...registration, role: "landlord" }).role, "landlord");
});

test("Вход нормализует email, но не изменяет пароль", () => {
  assert.deepEqual(validateLogin({ email: registration.email, password: " Secret123 " }), {
    email: "user@example.test",
    password: " Secret123 ",
  });
  assert.throws(() => validateLogin(null), { status: 400 });
});

test("Изменение профиля разрешает только имя и аватар", () => {
  assert.deepEqual(validateProfile({ name: " Новое имя " }), { name: "Новое имя" });
  assert.deepEqual(validateProfile({ avatar: "" }), { avatar: null });
  assert.deepEqual(validateProfile({ avatar: "https://example.test/avatar.png" }), {
    avatar: "https://example.test/avatar.png",
  });
  assert.throws(() => validateProfile({ role: "landlord" }), { status: 400 });
  assert.throws(() => validateProfile({ avatar: "invalid-url" }), { status: 400 });
  assert.throws(() => validateProfile({}), { status: 400 });
});

test("Конфигурация требует пароль БД и достаточный JWT_SECRET", () => {
  assert.throws(() => readConfig({}), /JWT_SECRET/);
  const secret = randomBytes(32).toString("hex");
  assert.throws(() => readConfig({ JWT_SECRET: secret }), /DB_PASSWORD/);
  assert.throws(() => readConfig({ JWT_SECRET: "short", DB_PASSWORD: "test" }), /32/);
  const config = readConfig({ JWT_SECRET: secret, DB_PASSWORD: "test", COOKIE_SECURE: "true" });
  assert.equal(config.database.database, "users_db");
  assert.equal(config.port, 4001);
  assert.equal(config.cookieSecure, true);
});

test("Пароли хешируются с индивидуальной солью и проверяются", async () => {
  const password = registration.password;
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.ok(!first.includes(password));
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("AnotherPassword123!", first), false);
  assert.equal(await verifyPassword(password, "invalid"), false);
});

test("Модель использует параметры SQL и возвращает только публичные поля", async () => {
  const calls = [];
  const publicUser = { id: "test-id", name: "Пользователь", role: "tenant" };
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [publicUser] };
    },
  };
  const model = createUserModel(pool);
  const user = await model.create({
    name: registration.name,
    email: "user@example.test",
    passwordHash: "example-hash",
    role: "tenant",
  });
  assert.equal(user, publicUser);
  assert.match(calls[0].sql, /VALUES \(\$1, \$2, \$3, \$4\)/);
  assert.deepEqual(calls[0].params, [registration.name, "user@example.test", "example-hash", "tenant"]);
  assert.ok(!calls[0].sql.split("RETURNING")[1].includes("password_hash"));
  await model.updateProfile("test-id", { avatar: null });
  assert.deepEqual(calls[1].params, ["test-id", null, true, null]);
  await model.updateProfile("test-id", { name: "Новое имя" });
  assert.deepEqual(calls[2].params, ["test-id", "Новое имя", false, null]);
});

test("Контроллер выполняет регистрацию, вход и обновление профиля через модель", async () => {
  let stored;
  let issuedFor;
  let cleared = false;
  const publicUser = () => {
    const { passwordHash, ...user } = stored;
    return user;
  };
  const model = {
    async create(data) {
      stored = { id: "test-user", ...data, avatar: null };
      return publicUser();
    },
    async findByEmail(email) {
      return stored.email === email ? stored : null;
    },
    async findById(id) {
      return stored.id === id ? publicUser() : null;
    },
    async updateProfile(id, changes) {
      if (stored.id !== id) return null;
      Object.assign(stored, changes);
      return publicUser();
    },
  };
  const session = {
    issue(res, user) { issuedFor = user.id; },
    clear() { cleared = true; },
  };
  const response = () => ({
    statusCode: 200,
    data: null,
    status(code) { this.statusCode = code; return this; },
    json(data) { this.data = data; return this; },
    end() { return this; },
  });
  const controller = createUserController(model, session);

  const registered = response();
  await controller.register({ body: registration }, registered);
  assert.equal(registered.statusCode, 201);
  assert.equal(issuedFor, stored.id);
  assert.equal(stored.email, "user@example.test");
  assert.equal(await verifyPassword(registration.password, stored.passwordHash), true);
  assert.ok(!Object.hasOwn(registered.data.user, "passwordHash"));

  const login = response();
  await controller.login({ body: { email: registration.email, password: registration.password } }, login);
  assert.equal(login.data.user.id, stored.id);
  assert.ok(!Object.hasOwn(login.data.user, "passwordHash"));
  await assert.rejects(
    controller.login({ body: { email: registration.email, password: "incorrectPassword" } }, response()),
    { status: 401 },
  );

  const updated = response();
  await controller.updateMe({ auth: { userId: stored.id }, body: { name: "Новое имя" } }, updated);
  assert.equal(updated.data.user.name, "Новое имя");

  const current = response();
  await controller.getMe({ auth: { userId: stored.id } }, current);
  assert.equal(current.data.user.name, "Новое имя");

  const logout = response();
  controller.logout({}, logout);
  assert.equal(logout.statusCode, 204);
  assert.equal(cleared, true);
});
