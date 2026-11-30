import test from "node:test";
import { randomUUID } from "node:crypto";
import { createCatalogCache } from "../src/cache.js";
import { exercisePropertyApi } from "./scenario.js";
import { MemoryRedis } from "./helpers.js";

function createMemoryModel() {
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

test("Express API: каталог, кеш, разграничение доступа и управление объявлением", async () => {
  await exercisePropertyApi({
    model: createMemoryModel(),
    cache: createCatalogCache(new MemoryRedis()),
    checkDatabase: async () => {},
    useInProcess: true,
  });
});
