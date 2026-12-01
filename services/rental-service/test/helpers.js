import { randomUUID } from "node:crypto";
import { alreadyApproved, alreadyDecided, duplicateRental, rentalNotFound } from "../src/errors.js";
import { assertStatusPermission } from "../src/validation.js";

export function createMemoryRentalModel() {
  const rentals = new Map();
  const copy = (value) => structuredClone(value);
  const belongs = (rental, actor) => actor.role === "tenant"
    ? rental.tenantId === actor.userId : rental.landlordId === actor.userId;
  const hasApproved = (propertyId) => [...rentals.values()].some((rental) =>
    rental.propertyId === propertyId && rental.status === "approved");

  return {
    async listForActor(actor) {
      return [...rentals.values()].filter((rental) => belongs(rental, actor)).map(copy);
    },
    async findForActor(id, actor) {
      const rental = rentals.get(id);
      return rental && belongs(rental, actor) ? copy(rental) : null;
    },
    async hasApproved(propertyId) {
      return hasApproved(propertyId);
    },
    async create({ property, tenant, message }) {
      if (hasApproved(property.id)) throw alreadyApproved();
      if ([...rentals.values()].some((rental) => rental.propertyId === property.id &&
          rental.tenantId === tenant.id && rental.status === "pending")) throw duplicateRental();
      const now = new Date().toISOString();
      const rental = {
        id: randomUUID(),
        propertyId: property.id, tenantId: tenant.id, landlordId: property.ownerId,
        tenantName: tenant.name, propertyTitle: property.title, propertyLocation: property.location,
        monthlyRent: property.monthlyRent, message, status: "pending", decisionReason: null,
        createdAt: now, updatedAt: now,
      };
      rentals.set(rental.id, rental);
      return copy(rental);
    },
    async changeStatus(id, actor, status) {
      assertStatusPermission(actor.role, status);
      const rental = rentals.get(id);
      if (!rental || !belongs(rental, actor)) throw rentalNotFound();
      if (rental.status !== "pending") throw alreadyDecided();
      if (status === "approved" && hasApproved(rental.propertyId)) throw alreadyApproved();
      rental.status = status;
      rental.updatedAt = new Date().toISOString();
      if (status === "approved") {
        for (const other of rentals.values()) {
          if (other.id !== id && other.propertyId === rental.propertyId && other.status === "pending") {
            other.status = "rejected";
            other.decisionReason = "another_approved";
            other.updatedAt = rental.updatedAt;
          }
        }
      }
      return copy(rental);
    },
  };
}

export function createFixtures() {
  const user = (name, role) => ({ id: randomUUID(), name, role });
  const landlord = user("Тестовый арендодатель", "landlord");
  const otherLandlord = user("Другой арендодатель", "landlord");
  const tenantA = user("Первый арендатор", "tenant");
  const tenantB = user("Второй арендатор", "tenant");
  const tenantC = user("Третий арендатор", "tenant");
  const property = (overrides = {}) => ({
    id: randomUUID(), ownerId: landlord.id,
    title: "Тестовая квартира", location: "Москва, тестовый район",
    monthlyRent: 65000, status: "published", isDemo: false,
    ...overrides,
  });
  const main = property();
  const secondary = property({ title: "Второе объявление" });
  const demo = property({ ownerId: null, isDemo: true });
  const archived = property({ status: "archived" });
  return {
    landlord, otherLandlord, tenantA, tenantB, tenantC,
    main, secondary, demo, archived,
    users: [landlord, otherLandlord, tenantA, tenantB, tenantC],
    properties: [main, secondary, demo, archived],
  };
}
