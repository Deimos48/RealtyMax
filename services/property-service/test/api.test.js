import test from "node:test";
import { createCatalogCache } from "../src/cache.js";
import { exercisePropertyApi } from "./scenario.js";
import { MemoryRedis, createMemoryPropertyModel } from "./helpers.js";

test("Express API: каталог, кеш, разграничение доступа и управление объявлением", async () => {
  await exercisePropertyApi({
    model: createMemoryPropertyModel(),
    cache: createCatalogCache(new MemoryRedis()),
    checkDatabase: async () => {},
    useInProcess: true,
  });
});
