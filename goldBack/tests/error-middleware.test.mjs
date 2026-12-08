import assert from "node:assert/strict";
import { test } from "node:test";

import globalError from "../middlewares/error.middleware.js";

function run(err) {
  const out = {};
  const res = {
    status(code) {
      out.status = code;
      return this;
    },
    json(body) {
      out.body = body;
      return this;
    },
  };
  const original = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(" "));
  try {
    globalError(err, {}, res, () => {});
  } finally {
    console.error = original;
  }
  return { ...out, logged };
}

test("P2021 / P2022 give a clear 500 and log code + meta server-side", () => {
  for (const code of ["P2021", "P2022"]) {
    const { status, body, logged } = run(
      Object.assign(new Error("raw prisma text"), {
        code,
        meta: { table: "CoachingReportDoctor" },
      }),
    );
    assert.equal(status, 500);
    assert.equal(
      body.message,
      "The database is missing a required update. Please contact support.",
    );
    assert.equal(body.status, "error");
    assert.ok(logged.some((l) => l.includes(code) && l.includes("CoachingReportDoctor")));
    assert.ok(!JSON.stringify(body).includes("raw prisma text"));
  }
});

test("existing mappings are unchanged", () => {
  assert.equal(run(Object.assign(new Error("x"), { code: "P2025" })).status, 404);
  assert.equal(run(Object.assign(new Error("x"), { code: "P2002" })).status, 409);
  assert.equal(run(Object.assign(new Error("x"), { code: "P2003" })).status, 409);
  const validation = run(Object.assign(new Error("x"), { name: "PrismaClientValidationError" }));
  assert.equal(validation.status, 400);
  assert.match(validation.body.message, /Some fields are invalid/);
  const generic = run(new Error("boom"));
  assert.equal(generic.status, 500);
  assert.equal(generic.body.message, "An unexpected error occurred. Please try again.");
  const client = run(Object.assign(new Error("Nope"), { statusCode: 403 }));
  assert.equal(client.status, 403);
  assert.equal(client.body.message, "Nope");
});
