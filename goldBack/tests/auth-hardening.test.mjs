import assert from "node:assert/strict";
import { test } from "node:test";

process.env.DATABASE_URL ||= "postgresql://u:p@localhost:5432/test";
process.env.JWT_ACCESS_SECRET_KEY ||= "test-secret";
process.env.JWT_ACCESS_EXPIRE_TIME ||= "1h";

const users = [
  { id: "u1", name: "A", email: "a@x.io", role: "MANAGER", isActive: true, password: "$2b$04$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali" },
  { id: "u2", name: "B", email: "b@x.io", role: "MEDICAL_REP", isActive: false },
];
let failDb = false;
const fake = {
  user: {
    findUnique: async ({ where }) => {
      if (failDb) throw Object.assign(new Error("connection lost"), { code: "P1001" });
      return users.find((u) => u.id === where.id || u.email === where.email) ?? null;
    },
  },
  request: { findMany: async () => [], findFirst: async () => null },
};
globalThis.prisma = fake;

const { guard } = await import("../middlewares/auth.middleware.js");
const { login } = await import("../controllers/auth.controller.js");
const authRoutes = (await import("../routes/auth.route.js")).default;
const { generateAccessToken } = await import("../utils/jwtToken.js");
const jwt = (await import("jsonwebtoken")).default;

const run = async (fn, req) => {
  let error = null;
  const res = { status() { return this; }, json() { return this; } };
  await fn(req, res, (e) => { error = e ?? null; });
  return error;
};
const bearer = (t, extra = {}) => ({ headers: { authorization: `Bearer ${t}` }, cookies: {}, body: {}, method: "GET", originalUrl: "/api/x", ...extra });

test("signup route no longer exists", () => {
  const paths = authRoutes.stack.map((l) => l.route?.path).filter(Boolean);
  assert.deepEqual(paths, ["/login"]);
});

test("login: non-string password / email objects are 400, never 500", async () => {
  for (const body of [{ email: "a@x.io", password: 12345 }, { email: { $ne: 1 }, password: "x" }, { email: "a@x.io", password: { a: 1 } }, {}]) {
    const err = await run(login, { body });
    assert.equal(err?.statusCode, 400, JSON.stringify(body));
  }
});

test("guard: token for a missing user is 401 (not 404)", async () => {
  const err = await run(guard, bearer(generateAccessToken("ghost", "MANAGER")));
  assert.equal(err.statusCode, 401);
});

test("guard: bad / expired / wrong-secret tokens are 401", async () => {
  for (const t of ["garbage", jwt.sign({ userId: "u1" }, "other"), jwt.sign({ userId: "u1" }, process.env.JWT_ACCESS_SECRET_KEY, { expiresIn: -5 })]) {
    assert.equal((await run(guard, bearer(t))).statusCode, 401);
  }
});

test("guard: a database failure is NOT reported as 401", async () => {
  failDb = true;
  const err = await run(guard, bearer(generateAccessToken("u1", "MANAGER")));
  failDb = false;
  assert.ok(err, "error forwarded");
  assert.notEqual(err.statusCode, 401);
  assert.equal(err.code, "P1001");
});

test("guard: deactivated account is 403 ACCOUNT_DEACTIVATED", async () => {
  const err = await run(guard, bearer(generateAccessToken("u2", "MEDICAL_REP")));
  assert.equal(err.statusCode, 403);
  assert.equal(err.code, "ACCOUNT_DEACTIVATED");
});

test("guard: token in the request body is no longer accepted", async () => {
  const err = await run(guard, { headers: {}, cookies: {}, method: "GET", originalUrl: "/api/x", body: { token: generateAccessToken("u1", "MANAGER") } });
  assert.equal(err.statusCode, 401);
});

test("guard: valid manager token passes", async () => {
  const req = bearer(generateAccessToken("u1", "MANAGER"));
  assert.equal(await run(guard, req), null);
  assert.equal(req.user.id, "u1");
});
