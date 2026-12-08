import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPRAISAL_BANDS,
  APPRAISAL_CATEGORIES,
  APPRAISAL_LIMITS,
} from "../config/appraisal-catalog.js";

// The frontend catalog is a mirror of the backend one: keep them in step.
const front = readFileSync(
  new URL("../../goldFront/features/appraisal/lib/catalog.ts", import.meta.url),
  "utf8",
);

test("frontend appraisal catalog mirrors the backend catalog", () => {
  for (const band of APPRAISAL_BANDS) {
    assert.ok(front.includes(JSON.stringify(band.label)), `band ${band.label}`);
    assert.ok(front.includes(JSON.stringify(band.definition)), `band def ${band.code}`);
  }
  for (const category of APPRAISAL_CATEGORIES) {
    assert.ok(front.includes(JSON.stringify(category.title)), category.title);
    for (const criterion of category.criteria) {
      assert.ok(front.includes(JSON.stringify(criterion.key)), criterion.key);
      assert.ok(front.includes(JSON.stringify(criterion.label)), criterion.label);
      assert.ok(
        front.includes(JSON.stringify(criterion.description)),
        `description of ${criterion.key}`,
      );
    }
  }
  assert.ok(front.includes(`CRITERION_COMMENT_MAX = ${APPRAISAL_LIMITS.criterionCommentMax}`));
  assert.ok(front.includes(`APPRAISAL_TEXT_MAX = ${APPRAISAL_LIMITS.textMax}`));
});
