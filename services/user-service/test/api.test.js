import test from "node:test";
import { randomUUID } from "node:crypto";
import { exerciseUserApi } from "./scenario.js";
import { createMemoryUserModel } from "./helpers.js";

test("REST API: регистрация, вход, профиль, проверки прав и выход", async () => {
  await exerciseUserApi({
    model: createMemoryUserModel(),
    checkDatabase: async () => {},
    email: `test-${randomUUID()}@example.test`,
  });
});
