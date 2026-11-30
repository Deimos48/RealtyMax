// Только модель знает структуру таблицы и SQL-запросы.
const publicFields = `
  id, name, email, role, avatar_url AS avatar,
  created_at AS "createdAt", updated_at AS "updatedAt"
`;

export function createUserModel(pool) {
  return {
    async create({ name, email, passwordHash, role }) {
      const { rows } = await pool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING ${publicFields}`,
        [name, email, passwordHash, role],
      );
      return rows[0];
    },

    async findByEmail(email) {
      const { rows } = await pool.query(
        `SELECT ${publicFields}, password_hash AS "passwordHash"
         FROM users WHERE email = $1`,
        [email],
      );
      return rows[0] || null;
    },

    async findById(id) {
      const { rows } = await pool.query(
        `SELECT ${publicFields} FROM users WHERE id = $1`,
        [id],
      );
      return rows[0] || null;
    },

    async updateProfile(id, changes) {
      const { rows } = await pool.query(
        `UPDATE users
         SET name = COALESCE($2, name),
             avatar_url = CASE WHEN $3::boolean THEN $4::varchar ELSE avatar_url END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING ${publicFields}`,
        [id, changes.name ?? null, Object.hasOwn(changes, "avatar"), changes.avatar ?? null],
      );
      return rows[0] || null;
    },
  };
}
