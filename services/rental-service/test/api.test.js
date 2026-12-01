import test from "node:test";
import { createMemoryRentalModel } from "./helpers.js";
import { exerciseRentalApi } from "./scenario.js";

test("Express API: полный жизненный цикл заявки, права ролей и межсервисные проверки", async () => {
  await exerciseRentalApi({
    model: createMemoryRentalModel(),
    checkDatabase: async () => {},
    useInProcess: true,
  });
});
