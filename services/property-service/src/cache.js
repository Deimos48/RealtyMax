import { createHash, randomUUID } from "node:crypto";

const generationKey = "realtymax:properties:generation";
const prefix = "realtymax:properties:v1:";

// Версия каталога меняется после записи. Ключи предыдущей версии сами истекают по TTL.
export function createCatalogCache(client, ttlSeconds = 60) {
  let requestedGeneration = 0;
  let appliedGeneration = 0;

  async function applyInvalidation() {
    const requested = requestedGeneration;
    if (requested === appliedGeneration) return true;
    if (!client.isReady) return false;
    try {
      await client.set(generationKey, randomUUID());
      appliedGeneration = Math.max(appliedGeneration, requested);
      return appliedGeneration === requestedGeneration;
    } catch {
      return false;
    }
  }

  async function getGeneration() {
    let generation = await client.get(generationKey);
    if (!generation) {
      await client.set(generationKey, randomUUID(), { NX: true });
      generation = await client.get(generationKey);
    }
    return generation;
  }

  return {
    isAvailable: () => client.isReady,

    async invalidate() {
      requestedGeneration++;
      // При недоступном Redis отложим инвалидирование до восстановления подключения.
      await applyInvalidation();
    },

    async readThrough(kind, params, load) {
      let key = null;
      if (client.isReady && await applyInvalidation()) {
        try {
          const generation = await getGeneration();
          if (generation) {
            const digest = createHash("sha256").update(JSON.stringify(params)).digest("hex");
            key = prefix + generation + ":" + kind + ":" + digest;
            const cached = await client.get(key);
            if (cached !== null) {
              return { data: JSON.parse(cached), status: "HIT" };
            }
          }
        } catch {
          key = null;
        }
      }

      const data = await load();
      if (!key) return { data, status: "BYPASS" };
      if (data !== null) {
        try {
          await client.set(key, JSON.stringify(data), { EX: ttlSeconds });
        } catch {
          return { data, status: "BYPASS" };
        }
      }
      return { data, status: "MISS" };
    },
  };
}
