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
