import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeForecastPeriodType } from "../utils/validation.js";

test("forecast periodType: canonical values and casing are accepted", () => {
  assert.equal(normalizeForecastPeriodType("Monthly"), "Monthly");
  assert.equal(normalizeForecastPeriodType("QUARTERLY"), "Quarterly");
  assert.equal(normalizeForecastPeriodType(" monthly "), "Monthly");
});

test("forecast periodType: anything else is 400", () => {
  for (const bad of ["BOGUS", "", undefined, null, 5, {}, "Weekly"])
    assert.throws(() => normalizeForecastPeriodType(bad), (e) => e.statusCode === 400);
});
