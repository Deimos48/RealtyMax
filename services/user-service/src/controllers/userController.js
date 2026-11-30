import { AppError } from "../errors.js";
import { validateRegistration, validateLogin, validateProfile } from "../validation.js";
import { hashPassword, verifyPassword, dummyPasswordHash } from "../security/password.js";

const invalidCredentials = () => new AppError(401, "INVALID_CREDENTIALS", "Неверный email или пароль.");
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Необходимо войти в аккаунт.");

export function createUserController(model, session) {
  return {
    async register(req, res) {
      const { password, ...data } = validateRegistration(req.body);
      const user = await model.create({
        ...data,
        passwordHash: await hashPassword(password),
      });

      session.issue(res, user);
      res.status(201).json({ user });
    },

    async login(req, res) {
      const { email, password } = validateLogin(req.body);
      const account = await model.findByEmail(email);
      const valid = await verifyPassword(password, account?.passwordHash ?? dummyPasswordHash);
      if (!account || !valid) {
        throw invalidCredentials();
      }

      const { passwordHash, ...user } = account;
      session.issue(res, user);
      res.json({ user });
    },

    logout(req, res) {
      session.clear(res);
      res.status(204).end();
    },

    async getMe(req, res) {
      const user = await model.findById(req.auth.userId);
      if (!user) {
        session.clear(res);
        throw unauthorized();
      }
      res.json({ user });
    },

    async updateMe(req, res) {
      const changes = validateProfile(req.body);
      const user = await model.updateProfile(req.auth.userId, changes);
      if (!user) {
        session.clear(res);
        throw unauthorized();
      }
      res.json({ user });
    },
  };
}
