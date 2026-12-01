import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readConfig } from "../src/config.js";
import { validateCatalogQuery, validateProperty, validatePropertyId } from "../src/validation.js";
import { createPropertyModel } from "../src/models/propertyModel.js";
import { createCatalogCache } from "../src/cache.js";
import { createPropertyController } from "../src/controllers/propertyController.js";
import { MemoryRedis, exampleProperty } from "./helpers.js";

test("Параметры каталога нормализуются для SQL и ключей кеша", () => {
  const filters = validateCatalogQuery({
    type: "Студия", location: " МОСКВА ", maxRent: "49999", minRooms: "1", limit: "12",
  });
  assert.deepEqual(filters, {
    type: "Студия", location: "москва", minRent: null, maxRent: 49999,
    rooms: null, minRooms: 1, limit: 12, offset: 0,
  });
  assert.deepEqual(filters, validateCatalogQuery({
    limit: "12", minRooms: "1", maxRent: "049999", location: "москва", type: "Студия",
  }));
  assert.throws(() => validateCatalogQuery({ minRent: "90000", maxRent: "50000" }), { status: 400 });
  assert.throws(() => validateCatalogQuery({ rooms: "2", minRooms: "3" }), { status: 400 });
  assert.throws(() => validateCatalogQuery({ limit: "101" }), { status: 400 });
  assert.throws(() => validateCatalogQuery({ type: "Неизвестно" }), { status: 400 });
  assert.throws(() => validateCatalogQuery({ location: ["Москва"] }), { status: 400 });
});

test("Новое объявление получает значения необязательных полей, проверяются ограничения", () => {
  const property = validateProperty({ ...exampleProperty, title: " Тестовая квартира " });
  assert.equal(property.title, exampleProperty.title);
  assert.equal(property.year, null);
  assert.equal(property.image, null);
  assert.deepEqual(property.benefits, []);
  assert.deepEqual(validateProperty({
    ...exampleProperty,
    benefits: [" Мебель ", "Мебель", "Метро рядом"],
    image: "https://example.test/photo.jpg",
  }).benefits, ["Мебель", "Метро рядом"]);
  assert.throws(() => validateProperty({ ...exampleProperty, monthlyRent: -1 }), { status: 400 });
  assert.throws(() => validateProperty({ ...exampleProperty, rooms: 2.5 }), { status: 400 });
  assert.throws(() => validateProperty({ ...exampleProperty, ownerId: randomUUID() }), { status: 400 });
  assert.throws(() => validateProperty({ ...exampleProperty, status: "archived" }), { status: 400 });
  assert.throws(() => validateProperty({ ...exampleProperty, image: "invalid-url" }), { status: 400 });
});

test("Редактирование допускает только изменяемые поля и допустимые статусы", () => {
  assert.deepEqual(validateProperty({ status: "archived" }, { partial: true }), { status: "archived" });
  assert.deepEqual(validateProperty({ floor: "", monthlyRent: 70000 }, { partial: true }), {
    monthlyRent: 70000, floor: null,
  });
  assert.throws(() => validateProperty({ isDemo: true }, { partial: true }), { status: 400 });
  assert.throws(() => validateProperty({}, { partial: true }), { status: 400 });
  const id = randomUUID();
  assert.equal(validatePropertyId(id.toUpperCase()), id);
  assert.throws(() => validatePropertyId("42"), { status: 400 });
});

test("Конфигурация задаёт отдельную БД, порт сервиса и время жизни кеша", () => {
  const env = { JWT_SECRET: "a".repeat(64), DB_PASSWORD: "test" };
  const config = readConfig(env);
  assert.equal(config.port, 4002);
  assert.equal(config.database.database, "properties_db");
  assert.equal(config.database.user, "properties_app");
  assert.equal(config.cacheTtlSeconds, 60);
  assert.throws(() => readConfig({ ...env, CACHE_TTL_SECONDS: "0" }));
  assert.throws(() => readConfig({ ...env, REDIS_URL: "http://localhost" }));
});

test("Модель передаёт значения фильтров параметрами SQL и формирует следующую страницу", async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [{ id: "a" }, { id: "b" }, { id: "c" }] };
    },
  };
  const model = createPropertyModel(pool);
  const filters = validateCatalogQuery({ location: "Тверской", minRent: "40000", limit: "2", offset: "4" });
  const result = await model.search(filters);
  assert.deepEqual(result, { properties: [{ id: "a" }, { id: "b" }], nextOffset: 6 });
  assert.deepEqual(calls[0].params, ["тверской", 40000, 3, 4]);
  assert.match(calls[0].sql, /status = 'published'/);
  assert.match(calls[0].sql, /strpos\(lower\(location\), \$1::text\)/);
  assert.match(calls[0].sql, /LIMIT \$3 OFFSET \$4/);
});

test("Изменение в модели ограничено идентификатором владельца", async () => {
  const calls = [];
  const model = createPropertyModel({
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [] };
    },
  });
  const propertyId = randomUUID();
  const ownerId = randomUUID();
  assert.equal(await model.update(propertyId, ownerId, { status: "archived", monthlyRent: 72000 }), null);
  assert.deepEqual(calls[0].params, [propertyId, ownerId, "archived", 72000]);
  assert.match(calls[0].sql, /WHERE id = \$1 AND owner_id = \$2 AND NOT is_demo/);
  assert.match(calls[0].sql, /status = \$3, monthly_rent = \$4/);
});

test("Внутренний запрос Rental Service читает актуальное состояние объекта из PostgreSQL", async () => {
  const id = randomUUID();
  const property = { id, ownerId: randomUUID(), status: "archived" };
  const calls = [];
  const model = createPropertyModel({
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows: [property] };
    },
  });
  assert.equal(await model.findForRental(id), property);
  assert.deepEqual(calls[0].params, [id]);
  assert.match(calls[0].sql, /owner_id AS "ownerId"/);
  assert.match(calls[0].sql, /FROM properties WHERE id = \$1/);
  assert.ok(!calls[0].sql.includes("status = 'published'"));
});

test("Redis-кеш различает фильтры, повторно выдаёт результат и соблюдает TTL", async () => {
  const redis = new MemoryRedis();
  const cache = createCatalogCache(redis, 60);
  let loads = 0;
  const load = async () => ({ revision: ++loads });
  assert.deepEqual(await cache.readThrough("list", { rooms: 2 }, load), {
    data: { revision: 1 }, status: "MISS",
  });
  assert.deepEqual(await cache.readThrough("list", { rooms: 2 }, load), {
    data: { revision: 1 }, status: "HIT",
  });
  assert.equal((await cache.readThrough("list", { rooms: 3 }, load)).status, "MISS");
  assert.ok(redis.writes.some(({ options }) => options.EX === 60));
  redis.now += 60;
  assert.equal((await cache.readThrough("list", { rooms: 2 }, load)).status, "MISS");
  assert.equal(loads, 3);
});

test("Изменение объявления инвалидирует каталог и подробности", async () => {
  const cache = createCatalogCache(new MemoryRedis());
  let rent = 65000;
  const load = async () => ({ monthlyRent: rent });
  assert.equal((await cache.readThrough("list", {}, load)).status, "MISS");
  assert.equal((await cache.readThrough("detail", "id", load)).status, "MISS");
  rent = 77000;
  await cache.invalidate();
  for (const [kind, key] of [["list", {}], ["detail", "id"]]) {
    const result = await cache.readThrough(kind, key, load);
    assert.equal(result.status, "MISS");
    assert.equal(result.data.monthlyRent, 77000);
  }
});

test("При недоступном Redis чтение идёт в PostgreSQL, инвалидирование повторяется при восстановлении", async () => {
  const redis = new MemoryRedis();
  const cache = createCatalogCache(redis);
  let value = 1;
  const load = async () => ({ value });
  await cache.readThrough("list", {}, load);
  redis.isReady = false;
  value = 2;
  await cache.invalidate();
  assert.deepEqual(await cache.readThrough("list", {}, load), { data: { value: 2 }, status: "BYPASS" });
  redis.isReady = true;
  assert.deepEqual(await cache.readThrough("list", {}, load), { data: { value: 2 }, status: "MISS" });
});

test("Контроллер создаёт и изменяет объект владельца, после записи сбрасывает кеш", async () => {
  const ownerId = randomUUID();
  const id = randomUUID();
  let saved;
  const model = {
    async create(owner, data) {
      assert.equal(owner, ownerId);
      saved = { ...data, id, ownerId: owner, status: "published" };
      return saved;
    },
    async update(propertyId, owner, changes) {
      assert.equal(propertyId, id);
      assert.equal(owner, ownerId);
      saved = { ...saved, ...changes };
      return saved;
    },
  };
  const cache = createCatalogCache(new MemoryRedis());
  const controller = createPropertyController(model, cache);
  const response = () => ({
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(data) { this.data = data; return this; },
  });
  const created = response();
  await controller.create({ auth: { userId: ownerId }, body: exampleProperty }, created);
  assert.equal(created.statusCode, 201);
  assert.equal(created.data.property.ownerId, ownerId);
  await cache.readThrough("detail", id, async () => saved);
  const updated = response();
  await controller.update({
    auth: { userId: ownerId }, params: { id }, body: { monthlyRent: 73000 },
  }, updated);
  assert.equal(updated.data.property.monthlyRent, 73000);
  assert.equal((await cache.readThrough("detail", id, async () => saved)).status, "MISS");
});
