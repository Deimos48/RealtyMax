import { randomUUID } from "node:crypto";

export function createMemoryUserModel() {
  const users = new Map();
  const publicUser = ({ passwordHash, ...user }) => user;

  return {
    async create(data) {
      if ([...users.values()].some((user) => user.email === data.email)) {
        throw Object.assign(new Error("Duplicate email"), {
          code: "23505", constraint: "users_email_key",
        });
      }
      const user = { id: randomUUID(), avatar: null, ...data };
      users.set(user.id, user);
      return publicUser(user);
    },
    async findById(id) {
      const user = users.get(id);
      return user ? publicUser(user) : null;
    },
    async findByEmail(email) {
      return [...users.values()].find((user) => user.email === email) || null;
    },
    async updateProfile(id, changes) {
      const user = users.get(id);
      if (!user) return null;
      Object.assign(user, changes);
      return publicUser(user);
    },
  };
}
