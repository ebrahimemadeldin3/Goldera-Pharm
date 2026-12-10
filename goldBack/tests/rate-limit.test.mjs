import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import { createLoginLimiter } from "../middlewares/rate-limit.middleware.js";

// A tiny app: password "good" succeeds, anything else is 401.
const start = async (opts) => {
  const app = express();
  app.use(express.json());
  app.post("/login", createLoginLimiter(opts), (req, res) =>
    req.body.password === "good" ? res.json({ ok: true }) : res.status(401).json({ message: "bad" }),
  );
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const post = async (email, password) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
    });
    return { status: res.status, body: await res.json() };
  };
  return { post, close: () => server.close() };
};

test("login limiter: 10 failures allowed, the 11th is 429 with a clear message", async () => {
  const { post, close } = await start();
  for (let i = 0; i < 10; i++) assert.equal((await post("a@x.io", "bad")).status, 401);
  const blocked = await post("a@x.io", "bad");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, "TOO_MANY_ATTEMPTS");
  assert.match(blocked.body.message, /Too many failed login attempts/);
  close();
});

test("login limiter: key is IP + email (other emails and case variants)", async () => {
  const { post, close } = await start({ limit: 3 });
  for (let i = 0; i < 3; i++) await post("Victim@x.io", "bad");
  assert.equal((await post("victim@x.io ", "bad")).status, 429, "same email, different case/space");
  assert.equal((await post("other@x.io", "bad")).status, 401, "another email is not blocked");
  close();
});

test("login limiter: successful logins are never counted", async () => {
  const { post, close } = await start({ limit: 3 });
  for (let i = 0; i < 20; i++) assert.equal((await post("a@x.io", "good")).status, 200);
  assert.equal((await post("a@x.io", "bad")).status, 401);
  close();
});
