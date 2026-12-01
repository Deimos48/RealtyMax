import { randomUUID } from "node:crypto";

export class MemoryRedis {
  isReady = true;
  entries = new Map();
  writes = [];
  now = 0;

  async get(key) {
    if (!this.isReady) throw new Error("Redis unavailable");
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= this.now) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key, value, options = {}) {
    if (!this.isReady) throw new Error("Redis unavailable");
    if (options.NX && await this.get(key) !== null) return null;
    this.entries.set(key, {
      value,
      expiresAt: options.EX ? this.now + options.EX : null,
    });
    this.writes.push({ key, options });
    return "OK";
  }
}

export const exampleProperty = {
  title: "Тестовая квартира",
  location: "Тестовый район",
  type: "Квартира",
  monthlyRent: 65000,
  rooms: 2,
  bathrooms: 1,
  area: 45.5,
  description: "Учебное объявление о сдаче квартиры.",
};

export function createMemoryPropertyModel() {
  const properties = new Map();
  const copied = (property) => structuredClone(property);
  return {
    async search(filters) {
      const found = [...properties.values()].filter((property) =>
        property.status === "published" &&
        (!filters.type || property.type === filters.type) &&
        (!filters.location || property.location.toLowerCase().includes(filters.location)) &&
        (filters.minRent === null || property.monthlyRent >= filters.minRent) &&
        (filters.maxRent === null || property.monthlyRent <= filters.maxRent) &&
        (filters.rooms === null || property.rooms === filters.rooms) &&
        (filters.minRooms === null || property.rooms >= filters.minRooms),
      );
      const next = filters.offset + filters.limit;
      return { properties: found.slice(filters.offset, next).map(copied), nextOffset: next < found.length ? next : null };
    },
    async findPublishedById(id) {
      const property = properties.get(id);
      return property?.status === "published" ? copied(property) : null;
    },
    async findForRental(id) {
      const property = properties.get(id);
      if (!property) return null;
      const { ownerId, title, location, monthlyRent, status, isDemo } = property;
      return { id, ownerId, title, location, monthlyRent, status, isDemo };
    },
    async listOwned(ownerId) {
      return [...properties.values()].filter((property) => property.ownerId === ownerId).map(copied);
    },
    async create(ownerId, data) {
      const property = { ...data, id: randomUUID(), ownerId, status: "published", isDemo: false };
      properties.set(property.id, property);
      return copied(property);
    },
    async update(id, ownerId, changes) {
      const property = properties.get(id);
      if (!property || property.ownerId !== ownerId || property.isDemo) return null;
      Object.assign(property, changes);
      return copied(property);
    },
  };
}
