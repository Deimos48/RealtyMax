import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchFilters } from "../src/scripts/components/search.js";
import { buildPropertyPayload } from "../src/scripts/components/propertyFormModal.js";
import {
  getCatalogData, getPropertyById, getMyProperties, createProperty, updateProperty,
  loginUser, getCurrentUser, logoutUser,
} from "../src/scripts/components/api.js";

test("Фильтры интерфейса преобразуются в параметры REST API", () => {
  assert.deepEqual(buildSearchFilters(), {});
  assert.deepEqual(buildSearchFilters({
    type: "Квартира", price: "medium", rooms: "3", location: " Тверской ",
  }), { type: "Квартира", location: "Тверской", minRent: 50000, maxRent: 100000, minRooms: 3 });
  assert.deepEqual(buildSearchFilters({ price: "low", rooms: "1" }), { maxRent: 49999, rooms: 1 });
  assert.deepEqual(buildSearchFilters({ price: "high" }), { minRent: 100001 });
});

test("Форма объявления формирует числовые параметры и необязательные поля", () => {
  const payload = buildPropertyPayload({
    title: " Квартира ", location: "Москва", type: "Квартира",
    monthlyRent: "65000", rooms: "2", bathrooms: "1", area: "45.5",
    year: "", floor: "  ", description: "Учебное объявление.",
    benefits: "Мебель\n\n Метро рядом ", image: "",
  });
  assert.equal(payload.title, "Квартира");
  assert.equal(payload.monthlyRent, 65000);
  assert.equal(payload.area, 45.5);
  assert.equal(payload.year, null);
  assert.equal(payload.floor, null);
  assert.equal(payload.image, null);
  assert.deepEqual(payload.benefits, ["Мебель", "Метро рядом"]);
  assert.ok(!Object.hasOwn(payload, "ownerId"));
});

test("REST-адаптер обращается к User Service и Property Service через gateway", async (t) => {
  const previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  const calls = [];
  const property = { id: "property-id", title: "Тест" };
  const user = { id: "user-id", name: "Тест", role: "landlord" };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const path = new URL(url, "http://localhost").pathname;
    if (path.endsWith("/logout")) return new Response(null, { status: 204 });
    let result;
    if (path.includes("/api/users/")) result = { user };
    else if (path.endsWith("/my")) result = { properties: [property] };
    else if (path === "/api/properties" && options.method === "GET") {
      result = { properties: [property], nextOffset: null };
    } else result = { property };
    return new Response(JSON.stringify(result), { status: options.method === "POST" ? 201 : 200 });
  };

  assert.deepEqual(await getCurrentUser(), user);
  assert.deepEqual(await loginUser({ email: "test@example.test", password: "ExamplePassword" }), user);
  assert.deepEqual((await getCatalogData({ location: "Москва", minRent: 50000, offset: 0 })).properties, [property]);
  assert.deepEqual(await getPropertyById(property.id), property);
  assert.deepEqual(await getMyProperties(), [property]);
  assert.deepEqual(await createProperty({ title: "Тест" }), property);
  assert.deepEqual(await updateProperty(property.id, { status: "archived" }), property);
  assert.equal(await logoutUser(), null);
  const catalogUrl = new URL(calls[2].url, "http://localhost");
  assert.equal(catalogUrl.searchParams.get("location"), "Москва");
  assert.equal(catalogUrl.searchParams.get("minRent"), "50000");
  assert.equal(catalogUrl.searchParams.get("offset"), "0");
  assert.deepEqual(calls.map(({ url, options }) =>
    [new URL(url, "http://localhost").pathname, options.method]), [
    ["/api/users/me", "GET"], ["/api/users/login", "POST"],
    ["/api/properties", "GET"], ["/api/properties/property-id", "GET"],
    ["/api/properties/my", "GET"], ["/api/properties", "POST"],
    ["/api/properties/property-id", "PATCH"], ["/api/users/logout", "POST"],
  ]);
  assert.ok(calls.every(({ options }) => options.credentials === "same-origin"));
  assert.deepEqual(JSON.parse(calls[6].options.body), { status: "archived" });

  globalThis.fetch = async () => new Response(JSON.stringify({ message: "Объявление не найдено." }), { status: 404 });
  await assert.rejects(getPropertyById(property.id), { status: 404, message: "Объявление не найдено." });
});
