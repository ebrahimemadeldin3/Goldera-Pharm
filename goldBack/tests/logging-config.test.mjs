import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";

process.env.DATABASE_URL ||= "postgresql://u:p@localhost:5432/test";

const capture = async (nodeEnv, fn) => {
  const prev = process.env.NODE_ENV;
  // logger reads NODE_ENV at import time: use a fresh child per mode.
  const res = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", `
      import { logError } from "./utils/logger.js";
      const err = Object.assign(new Error("boom"), { code: "P2002", meta: { secret: "row-data" }, query: "SELECT secret" });
      logError("Ctx", err);
      logError(err);
      logError("Str", "plain");
    `],
    { cwd: new URL("..", import.meta.url), env: { ...process.env, NODE_ENV: nodeEnv, CLIENT_URL: "http://x" }, encoding: "utf8" },
  );
  process.env.NODE_ENV = prev;
  return res.stderr;
};

test("logError: development shows message + stack, never the raw error object", async () => {
  const out = await capture("development");
  assert.match(out, /Ctx: boom/);
  assert.match(out, /at /);
  assert.doesNotMatch(out, /row-data|SELECT secret|meta/);
});

test("logError: production logs name, code and message only (no stack)", async () => {
  const out = await capture("production");
  assert.match(out, /Ctx: Error \[P2002\]: boom/);
  assert.doesNotMatch(out, /\n\s+at |row-data|SELECT secret/);
});

test("config: CLIENT_URL is required in production, optional in development", () => {
  const run = (env) =>
    spawnSync(process.execPath, ["--input-type=module", "-e", `import { CLIENT_URL } from "./config/index.js"; console.log("URL=" + CLIENT_URL);`], {
      cwd: new URL("..", import.meta.url),
      env: { PATH: process.env.PATH, DATABASE_URL: "postgresql://u:p@localhost:5432/test", ...env },
      encoding: "utf8",
    });
  const prod = run({ NODE_ENV: "production" });
  assert.notEqual(prod.status, 0);
  assert.match(prod.stderr, /CLIENT_URL must be set/);
  assert.match(run({ NODE_ENV: "production", CLIENT_URL: "https://app.example" }).stdout, /URL=https:\/\/app.example/);
  assert.match(run({ NODE_ENV: "development" }).stdout, /URL=http:\/\/localhost:3000/);
});
