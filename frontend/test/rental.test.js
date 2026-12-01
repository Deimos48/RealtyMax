import test from "node:test";
import assert from "node:assert/strict";
import { getRentalAction, getRentalActions, rentalStatusLabel } from "../src/scripts/components/rentalManagement.js";
import { buildRentalPayload } from "../src/scripts/components/rentalFormModal.js";
import {
  getRentalAvailability, getMyRentals, getIncomingRentals, createRental, changeRentalStatus,
} from "../src/scripts/components/api.js";

const property = { id: "property-id", ownerId: "owner-id", status: "published", isDemo: false };
const tenant = { role: "tenant" };
const landlord = { role: "landlord" };

test("Доступность подачи заявки зависит от объявления, роли и существующих заявок", () => {
  assert.equal(getRentalAction(property, null).action, "login");
  assert.equal(getRentalAction(property, tenant).action, "apply");
  assert.equal(getRentalAction(property, landlord).disabled, true);
  assert.equal(getRentalAction({ ...property, isDemo: true, ownerId: null }, tenant).disabled, true);
  assert.equal(getRentalAction({ ...property, status: "archived" }, tenant).disabled, true);
  assert.equal(getRentalAction(property, tenant, { hasApproved: true }).disabled, true);
  assert.equal(getRentalAction(property, tenant, { hasPending: true }).disabled, true);
  assert.equal(getRentalAction(property, tenant, { checking: true }).disabled, true);
  assert.equal(getRentalAction(property, tenant, { unknown: true }).action, "apply");
});

test("Интерфейс допускает только разрешённые действия с ожидающими заявками", () => {
  assert.deepEqual(getRentalActions("tenant", "pending").map(({ status }) => status), ["cancelled"]);
  assert.deepEqual(getRentalActions("landlord", "pending").map(({ status }) => status), ["approved", "rejected"]);
  for (const status of ["approved", "rejected", "cancelled"]) {
    assert.deepEqual(getRentalActions("tenant", status), []);
    assert.deepEqual(getRentalActions("landlord", status), []);
  }
  assert.equal(rentalStatusLabel("pending"), "На рассмотрении");
  assert.equal(rentalStatusLabel("approved"), "Одобрена");
});

test("Форма передаёт серверу только идентификатор объявления и сообщение", () => {
  assert.deepEqual(buildRentalPayload(property.id, "  Готов заселиться в декабре.  "), {
    propertyId: property.id, message: "Готов заселиться в декабре.",
  });
  assert.deepEqual(buildRentalPayload(property.id), { propertyId: property.id, message: "" });
});

test("REST-адаптер Rental Service отправляет запросы через gateway", async (t) => {
  const previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  const calls = [];
  const rental = { id: "rental-id", propertyId: property.id, status: "pending" };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const path = new URL(url, "http://localhost").pathname;
    let data;
    if (path.includes("/availability/")) data = { hasApproved: false };
    else if (path.endsWith("/my") || path.endsWith("/incoming")) data = { rentals: [rental] };
    else data = { rental };
    return new Response(JSON.stringify(data), { status: options.method === "POST" ? 201 : 200 });
  };
  assert.deepEqual(await getRentalAvailability(property.id), { hasApproved: false });
  assert.deepEqual(await getMyRentals(), [rental]);
  assert.deepEqual(await getIncomingRentals(), [rental]);
  assert.deepEqual(await createRental({ propertyId: property.id, message: "Тест" }), rental);
  assert.deepEqual(await changeRentalStatus(rental.id, "approved"), rental);
  assert.deepEqual(calls.map(({ url, options }) => [url, options.method]), [
    ["/api/rentals/availability/property-id", "GET"],
    ["/api/rentals/my", "GET"],
    ["/api/rentals/incoming", "GET"],
    ["/api/rentals", "POST"],
    ["/api/rentals/rental-id/status", "PATCH"],
  ]);
  assert.ok(calls.every(({ options }) => options.credentials === "same-origin"));
  assert.deepEqual(JSON.parse(calls[3].options.body), { propertyId: property.id, message: "Тест" });
  assert.deepEqual(JSON.parse(calls[4].options.body), { status: "approved" });
  globalThis.fetch = async () => new Response(JSON.stringify({ message: "Заявка уже существует." }), { status: 409 });
  await assert.rejects(createRental({ propertyId: property.id }), { status: 409 });
});
