import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/* --------------------------- in-memory Prisma fake -------------------------- */
// config/db.js reuses globalThis.prisma, so controllers/middleware run against
// this fake and no database is touched.
process.env.DATABASE_URL ||= "postgresql://u:p@localhost:5432/test";
process.env.JWT_ACCESS_SECRET_KEY ||= "test-secret";
process.env.JWT_ACCESS_EXPIRE_TIME ||= "1h";

const matches = (row, where = {}) =>
  Object.entries(where).every(([key, cond]) => {
    if (key === "OR") return cond.some((w) => matches(row, w));
    if (key === "AND") return cond.every((w) => matches(row, w));
    const v = row[key];
    if (cond === null) return v == null;
    if (cond instanceof Date) return v?.getTime() === cond.getTime();
    if (typeof cond === "object") {
      if ("in" in cond) return cond.in.includes(v);
      if ("lt" in cond) return v != null && v < cond.lt;
      if ("not" in cond) return v !== cond.not;
      if ("notIn" in cond) return !cond.notIn.includes(v);
      return false;
    }
    return v === cond;
  });

const db = { users: [], requests: [] };
const lastMatch = (rows, where) => [...rows].reverse().find((r) => matches(r, where)) ?? null;
const fake = {
  user: {
    findUnique: async ({ where }) =>
      db.users.find((u) => u.id === where.id) ?? null,
  },
  request: {
    findMany: async ({ where }) => db.requests.filter((r) => matches(r, where)),
    // newest match first, like orderBy createdAt desc
    findFirst: async ({ where }) => lastMatch(db.requests, where),
    findUnique: async ({ where }) => {
      const r = db.requests.find((x) => x.id === where.id);
      return r ? { ...r, user: db.users.find((u) => u.id === r.userId) } : null;
    },
    updateMany: async ({ where, data }) => {
      const hit = db.requests.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
    update: async ({ where, data }) => {
      const r = db.requests.find((x) => x.id === where.id);
      Object.assign(r, data);
      return r;
    },
    create: async ({ data }) => {
      const { user, leaveRequest, ...rest } = data;
      const dup = db.requests.some(
        (r) =>
          rest.type === "RETURN_FROM_VACATION" &&
          r.leaveRequestId === leaveRequest?.connect.id &&
          r.status === "PENDING",
      );
      if (dup) throw Object.assign(new Error("unique"), { code: "P2002" });
      const row = {
        id: `req-${db.requests.length + 1}`,
        status: "PENDING",
        returnedAt: null,
        userId: user.connect.id,
        leaveRequestId: leaveRequest?.connect.id ?? null,
        ...rest,
      };
      db.requests.push(row);
      return row;
    },
  },
  $transaction: async (cb) => cb(fake),
};
globalThis.prisma = fake;

const vacation = await import("../utils/vacation.js");
const { guard } = await import("../middlewares/auth.middleware.js");
const { updateRequest, createRequest } = await import(
  "../controllers/request.controller.js"
);
const { reactivateRep } = await import("../controllers/manager.controller.js");
const { generateAccessToken } = await import("../utils/jwtToken.js");

const NOW = new Date("2026-12-08T09:00:00+03:00"); // Riyadh "today" = 2026-12-08
const d = (key) => new Date(`${key}T00:00:00.000Z`);
const reset = () => {
  db.users = [
    { id: "mgr", role: "MANAGER", managerId: null, supervisorId: null, name: "Mgr", isActive: true },
    { id: "mgr2", role: "MANAGER", managerId: null, supervisorId: null, name: "Other", isActive: true },
    { id: "sup", role: "SUPERVISOR", managerId: "mgr", supervisorId: null, name: "Sup", isActive: true },
    { id: "rep", role: "MEDICAL_REP", managerId: "mgr", supervisorId: "sup", name: "Rep", isActive: true },
    { id: "rep2", role: "MEDICAL_REP", managerId: "mgr2", supervisorId: null, name: "Rep2", isActive: true },
  ];
  db.requests = [];
};
const leave = (over = {}) => ({
  id: "leave-1",
  type: "LEAVE",
  status: "APPROVED",
  userId: "rep",
  leaveStartDate: d("2026-12-01"),
  leaveEndDate: d("2026-12-20"),
  returnedAt: null,
  ...over,
});
const res = () => ({
  code: 200,
  body: null,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
});
const run = async (fn, req) => {
  const r = res();
  let error = null;
  await fn(req, r, (e) => { error = e ?? null; });
  return { res: r, error };
};

/* -------------------------------- dates -------------------------------- */

test("leave dates: valid range, same-day, and end before start", () => {
  const ok = vacation.validateLeaveDates("2026-12-01", "2026-12-10");
  assert.equal(ok.days, 10);
  assert.equal(vacation.validateLeaveDates("2026-12-01", "2026-12-01").days, 1);
  assert.throws(
    () => vacation.validateLeaveDates("2026-12-10", "2026-12-01"),
    (e) => e.statusCode === 400 && /before the start/.test(e.message),
  );
});

test("leave dates: missing or malformed values are 400", () => {
  for (const [s, e] of [[undefined, "2026-12-01"], ["2026-12-01", ""], ["2026-02-30", "2026-03-02"], ["abc", "def"]])
    assert.throws(() => vacation.validateLeaveDates(s, e), (err) => err.statusCode === 400);
});

test("past start dates are allowed", () => {
  assert.equal(vacation.validateLeaveDates("2026-01-01", "2026-01-03").days, 3);
});

/* ------------------------------- overlap ------------------------------- */

test("overlap: pending and open approved leave block; returned/rejected do not", async () => {
  reset();
  db.requests.push(
    leave({ id: "a", status: "PENDING", leaveStartDate: d("2027-01-10"), leaveEndDate: d("2027-01-20") }),
    leave({ id: "b", status: "APPROVED", leaveStartDate: d("2027-03-01"), leaveEndDate: d("2027-03-10") }),
    leave({ id: "c", status: "APPROVED", returnedAt: NOW, leaveStartDate: d("2027-05-01"), leaveEndDate: d("2027-05-10") }),
    leave({ id: "d", status: "REJECTED", leaveStartDate: d("2027-07-01"), leaveEndDate: d("2027-07-10") }),
  );
  const check = (s, e) => vacation.assertNoLeaveOverlap("rep", s, e);
  await assert.rejects(check("2027-01-15", "2027-01-25"), (e) => e.statusCode === 409 && e.code === "LEAVE_OVERLAP");
  await assert.rejects(check("2027-03-10", "2027-03-12"), (e) => e.code === "LEAVE_OVERLAP"); // touching day overlaps
  await check("2027-05-05", "2027-05-06"); // returned leave: free again
  await check("2027-07-05", "2027-07-06"); // rejected: free
  await check("2027-02-01", "2027-02-02"); // gap
  await vacation.assertNoLeaveOverlap("rep2", "2027-01-15", "2027-01-25"); // other user's leave is irrelevant
});

/* ------------------------- vacation status helper ------------------------- */

test("status: future start, active, ended-but-not-returned, returned", async () => {
  reset();
  const status = async (l) => {
    db.requests = [l];
    return vacation.getVacationStatus("rep", { now: NOW });
  };
  const future = await status(leave({ leaveStartDate: d("2026-12-09") }));
  assert.equal(future.onVacation, false, "starts tomorrow: still ACTIVE");

  const startsToday = await status(leave({ leaveStartDate: d("2026-12-08") }));
  assert.equal(startsToday.onVacation, true, "starts today (Riyadh): locked");

  const active = await status(leave());
  assert.equal(active.onVacation, true);
  assert.equal(active.endDate, "2026-12-20");
  assert.equal(active.returnOverdue, false);
  assert.equal(active.returnRequest, null);

  const ended = await status(leave({ leaveEndDate: d("2026-12-07") }));
  assert.equal(ended.onVacation, true, "nothing changes automatically at endDate");
  assert.equal(ended.returnOverdue, true);

  const endsToday = await status(leave({ leaveEndDate: d("2026-12-08") }));
  assert.equal(endsToday.returnOverdue, false);

  const returned = await status(leave({ returnedAt: NOW }));
  assert.equal(returned.onVacation, false);

  const pending = await status(leave({ status: "PENDING" }));
  assert.equal(pending.onVacation, false, "pending leave never locks");
});

test("status uses the Riyadh date near midnight UTC", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2026-12-09") })];
  // 2026-12-08T22:00Z is already 2026-12-09 01:00 in Riyadh
  const s = await vacation.getVacationStatus("rep", { now: new Date("2026-12-08T22:00:00Z") });
  assert.equal(s.onVacation, true);
});

test("bulk status returns an entry for every id", async () => {
  reset();
  db.requests = [leave()];
  const map = await vacation.getVacationStatusMap(["rep", "rep2"], { now: NOW });
  assert.equal(map.get("rep").onVacation, true);
  assert.equal(map.get("rep2").onVacation, false);
});

/* ------------------------------ legacy backfill ----------------------------- */

test("legacy approved leave (backfilled with returnedAt) locks nobody", async () => {
  reset();
  // Nagham-like row: approved, already ended, returnedAt set by the migration.
  db.requests = [leave({ leaveStartDate: d("2026-10-29"), leaveEndDate: d("2026-11-30"), returnedAt: NOW })];
  assert.equal((await vacation.getVacationStatus("rep", { now: NOW })).onVacation, false);
});

test("migration backfills approved leaves, keeps it additive, adds the partial index", () => {
  const sql = readFileSync(
    new URL("../prisma/migrations/20261209100000_rep_vacation_status/migration.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /UPDATE "Request"\s+SET "returnedAt" = NOW\(\)\s+WHERE "type" = 'LEAVE' AND "status" = 'APPROVED'/);
  assert.match(sql, /CREATE UNIQUE INDEX "Request_one_pending_return_per_leave"[\s\S]*WHERE "leaveRequestId" IS NOT NULL AND "status" = 'PENDING'/);
  assert.doesNotMatch(sql, /DROP\s+(TABLE|COLUMN)|TRUNCATE|DELETE\s+FROM/i);
});

/* -------------------------- return request rules -------------------------- */

const repReq = (body, vac) => ({
  user: { id: "rep", role: "MEDICAL_REP", managerId: "mgr" },
  vacation: vac,
  body,
  files: {},
});

test("return request: accepted BEFORE the leave end date (early return)", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2020-01-01"), leaveEndDate: d("2999-01-01") })];
  const vac = await vacation.getVacationStatus("rep");
  assert.equal(vac.onVacation, true);
  const { error, res: r } = await run(createRequest, repReq({ type: "RETURN_FROM_VACATION" }, vac));
  assert.equal(error, null);
  assert.equal(r.code, 201);
  assert.equal(db.requests.at(-1).leaveRequestId, "leave-1");
  assert.equal(db.requests.at(-1).type, "RETURN_FROM_VACATION");
  const after = await vacation.getVacationStatus("rep");
  assert.equal(after.returnRequest.status, "PENDING", "status exposes the pending return request");
  assert.equal("canRequestReturn" in after, false, "no on-or-after rule any more");
});

test("return request: not on vacation is rejected", async () => {
  reset();
  const { error } = await run(
    createRequest,
    repReq({ type: "RETURN_FROM_VACATION" }, await vacation.getVacationStatus("rep")),
  );
  assert.equal(error.code, "NOT_ON_VACATION");
});

test("return request: created on/after endDate, duplicate pending is 409", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2020-01-01"), leaveEndDate: d("2020-02-01") })];
  const vac = await vacation.getVacationStatus("rep");
  const first = await run(createRequest, repReq({ type: "RETURN_FROM_VACATION" }, vac));
  assert.equal(first.error, null);
  assert.equal(first.res.code, 201);
  assert.equal(db.requests.at(-1).leaveRequestId, "leave-1");
  const second = await run(createRequest, repReq({ type: "RETURN_FROM_VACATION" }, vac));
  assert.equal(second.error.statusCode, 409);
  assert.equal(second.error.code, "RETURN_ALREADY_PENDING");
});

test("return request: a vacationing rep cannot create any other type (403 ON_VACATION)", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2020-01-01") })];
  const vac = await vacation.getVacationStatus("rep");
  const { error } = await run(createRequest, repReq({ type: "EXPENSE", title: "x", subject: "x" }, vac));
  assert.equal(error.statusCode, 403);
  assert.equal(error.code, "ON_VACATION");
});

const managerReq = (id, status, userId = "mgr", role = "MANAGER") => ({
  user: { id: userId, role },
  params: { id },
  body: { status },
});

const seedReturn = (over = {}) => {
  reset();
  db.requests = [
    leave({ leaveStartDate: d("2020-01-01"), leaveEndDate: d("2020-02-01") }),
    { id: "ret-1", type: "RETURN_FROM_VACATION", status: "PENDING", userId: "rep", leaveRequestId: "leave-1", returnedAt: null, ...over },
  ];
};

test("return approve: closes the leave in the same transaction, rep becomes ACTIVE", async () => {
  seedReturn();
  const { error, res: r } = await run(updateRequest, managerReq("ret-1", "APPROVED"));
  assert.equal(error, null);
  assert.equal(r.code, 200);
  const closed = db.requests.find((x) => x.id === "leave-1");
  assert.ok(closed.returnedAt instanceof Date);
  assert.equal(closed.returnSource, "REQUEST");
  assert.equal(closed.returnedById, "mgr");
  assert.equal((await vacation.getVacationStatus("rep")).onVacation, false);
});

test("return reject: no status change, then the rep can resend (early return, leave not ended)", async () => {
  seedReturn();
  db.requests[0].leaveEndDate = d("2999-01-01");
  const { error } = await run(updateRequest, managerReq("ret-1", "REJECTED"));
  assert.equal(error, null);
  assert.equal(db.requests.find((x) => x.id === "leave-1").returnedAt, null);
  const vac = await vacation.getVacationStatus("rep");
  assert.equal(vac.onVacation, true, "still on vacation");
  const resend = await run(createRequest, repReq({ type: "RETURN_FROM_VACATION" }, vac));
  assert.equal(resend.error, null);
  assert.equal(resend.res.code, 201);
  const latest = await vacation.getVacationStatus("rep");
  assert.equal(latest.returnRequest.id, resend.res.body.data.id, "latest return request is the resent one");
  assert.equal(latest.returnRequest.status, "PENDING");
});

test("return approve: leave already closed (e.g. reactivated) is 409, nothing changes", async () => {
  seedReturn();
  db.requests[0].returnedAt = NOW;
  const { error } = await run(updateRequest, managerReq("ret-1", "APPROVED"));
  assert.equal(error.statusCode, 409);
  assert.equal(error.code, "LEAVE_ALREADY_CLOSED");
});

test("only the rep's own manager decides LEAVE and RETURN (supervisor / other manager = 403)", async () => {
  for (const id of ["leave-1", "ret-1"]) {
    seedReturn();
    db.requests[0].status = "PENDING";
    const sup = await run(updateRequest, managerReq(id, "APPROVED", "sup", "SUPERVISOR"));
    assert.equal(sup.error.statusCode, 403);
    const other = await run(updateRequest, managerReq(id, "APPROVED", "mgr2", "MANAGER"));
    assert.equal(other.error.statusCode, 403);
  }
  const missing = await run(updateRequest, managerReq("nope", "APPROVED"));
  assert.equal(missing.error.statusCode, 404);
});

/* ------------------------------- reactivate ------------------------------- */

const reactivate = (id, actor = "mgr") =>
  run(reactivateRep, { user: { id: actor, role: "MANAGER" }, params: { id } });

test("reactivate: 404 unknown, 403 other manager's rep, 400 when not on vacation", async () => {
  seedReturn();
  assert.equal((await reactivate("ghost")).error.statusCode, 404);
  assert.equal((await reactivate("rep", "mgr2")).error.statusCode, 403);
  assert.equal((await reactivate("sup")).error.statusCode, 403); // not a rep
  db.requests[0].returnedAt = NOW;
  const none = await reactivate("rep");
  assert.equal(none.error.statusCode, 400);
  assert.equal(none.error.code, "NOT_ON_VACATION");
});

test("reactivate: closes the leave as MANAGER_REACTIVATE and settles a pending return request", async () => {
  seedReturn();
  const { error, res: r } = await reactivate("rep");
  assert.equal(error, null);
  assert.equal(r.code, 200);
  const closed = db.requests.find((x) => x.id === "leave-1");
  assert.equal(closed.returnSource, "MANAGER_REACTIVATE");
  assert.equal(closed.returnedById, "mgr");
  assert.equal(db.requests.find((x) => x.id === "ret-1").status, "APPROVED");
  assert.equal((await vacation.getVacationStatus("rep")).onVacation, false);
});

test("reactivate is not allowed for a rep whose leave has not started", async () => {
  seedReturn();
  db.requests[0].leaveStartDate = d("2999-01-01");
  assert.equal((await reactivate("rep")).error.code, "NOT_ON_VACATION");
});

/* ------------------------------- lock middleware ------------------------------- */

const guardCall = async (userId, method, url) => {
  const token = generateAccessToken(userId, "x");
  const req = { method, originalUrl: url, headers: { authorization: `Bearer ${token}` }, cookies: {}, body: {} };
  const out = await run(guard, req);
  return { ...out, req };
};

test("lock allow-list is exact (pure matcher)", () => {
  const ok = (m, p) => vacation.isRouteAllowedOnVacation(m, p);
  for (const [m, p] of [
    ["POST", "/api/auth/login"],
    ["GET", "/api/profiles"],
    ["GET", "/api/reps/me"],
    ["GET", "/api/notifications"],
    ["GET", "/api/requests"],
    ["GET", "/api/requests?page=1&limit=1000"],
    ["POST", "/api/requests"],
    ["POST", "/api/requests/"],
  ])
    assert.equal(ok(m, p), true, `${m} ${p}`);
  for (const [m, p] of [
    ["PATCH", "/api/profiles"],
    ["PATCH", "/api/notifications"], // no such route: not allow-listed
    ["POST", "/api/profiles/profile-image"],
    ["GET", "/api/reps"],
    ["GET", "/api/reps/dashboard"],
    ["GET", "/api/dashboard/rep"],
    ["GET", "/api/visits"],
    ["POST", "/api/visits"],
    ["GET", "/api/plans"],
    ["GET", "/api/doctors"],
    ["GET", "/api/products"],
    ["GET", "/api/appraisals/rep"],
    ["GET", "/api/coaching-reports/rep"],
    ["POST", "/api/forecasts"],
    ["PATCH", "/api/requests/abc"],
    ["DELETE", "/api/requests"],
    ["GET", "/api/requests/extra"],
  ])
    assert.equal(ok(m, p), false, `${m} ${p}`);
});

test("guard: rep on vacation gets 403 ON_VACATION outside the allow-list, passes inside it", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2020-01-01"), leaveEndDate: d("2999-01-01") })];
  for (const [m, u] of [["GET", "/api/visits"], ["POST", "/api/plans"], ["GET", "/api/dashboard/rep"], ["PATCH", "/api/profiles"]]) {
    const { error } = await guardCall("rep", m, u);
    assert.equal(error?.statusCode, 403, `${m} ${u}`);
    assert.equal(error.code, "ON_VACATION");
    assert.match(error.message, /on vacation/i);
  }
  for (const [m, u] of [["GET", "/api/profiles"], ["GET", "/api/reps/me"], ["GET", "/api/notifications"], ["GET", "/api/requests?page=1"], ["POST", "/api/requests"]]) {
    const { error, req } = await guardCall("rep", m, u);
    assert.equal(error, null, `${m} ${u}`);
    assert.equal(req.vacation.onVacation, true);
  }
});

test("guard: active rep, returned rep, legacy rep and managers are never locked", async () => {
  reset();
  for (const userId of ["rep", "mgr", "sup"]) {
    const { error } = await guardCall(userId, "GET", "/api/visits");
    assert.equal(error, null, userId);
  }
  db.requests = [leave({ returnedAt: NOW })];
  assert.equal((await guardCall("rep", "GET", "/api/visits")).error, null);
  db.requests = [leave({ leaveStartDate: d("2999-01-01"), leaveEndDate: d("2999-02-01") })];
  assert.equal((await guardCall("rep", "GET", "/api/visits")).error, null, "future leave");
});

/* ----------------------------- creation exclusions ---------------------------- */

test("exclusion: new work for a vacationing rep is 400 REP_ON_VACATION; backdated visits before the leave stay allowed", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2026-12-01"), leaveEndDate: d("2999-01-01") })];
  await assert.rejects(vacation.assertRepNotOnVacation("rep"), (e) => e.statusCode === 400 && e.code === "REP_ON_VACATION");
  await assert.rejects(
    vacation.assertRepNotOnVacation("rep", { onOrAfterKey: "2026-12-05" }),
    (e) => e.code === "REP_ON_VACATION",
  );
  await vacation.assertRepNotOnVacation("rep", { onOrAfterKey: "2026-11-30" });
  await vacation.assertRepNotOnVacation("rep2");
});

/* ----------------------------- vacation day counts ---------------------------- */
// NOW = Riyadh 2026-12-08.

const taken = async (...leaves) => {
  reset();
  db.requests = leaves;
  return (await vacation.getVacationStatsMap(["rep"], { now: NOW, withHistory: true })).get("rep");
};

test("days: legacy leave counts its planned days, ignoring the backfill returnedAt", async () => {
  // Nagham-style: 2026-10-29..2026-11-30 = 33 days, returnedAt = migration time (today)
  const s = await taken(
    leave({ leaveStartDate: d("2026-10-29"), leaveEndDate: d("2026-11-30"), leaveDaysCount: 33, returnedAt: NOW, returnSource: null }),
  );
  assert.equal(s.vacationDaysTaken, 33);
  assert.equal(s.currentVacation, null);
  assert.equal(s.history[0].state, "LEGACY");
});

test("days: legacy leave without leaveDaysCount falls back to end - start + 1", async () => {
  const s = await taken(leave({ leaveStartDate: d("2026-11-01"), leaveEndDate: d("2026-11-10"), returnedAt: NOW }));
  assert.equal(s.vacationDaysTaken, 10);
});

test("days: open leave mid-way is inclusive of today", async () => {
  const s = await taken(leave({ leaveStartDate: d("2026-12-05"), leaveEndDate: d("2026-12-20"), leaveDaysCount: 16 }));
  assert.equal(s.vacationDaysTaken, 4);
  assert.deepEqual(s.currentVacation, { dayNumber: 4, plannedDays: 16, overdueDays: 0 });
});

test("days: open leave on its first and last day", async () => {
  const first = await taken(leave({ leaveStartDate: d("2026-12-08"), leaveEndDate: d("2026-12-10"), leaveDaysCount: 3 }));
  assert.deepEqual(first.currentVacation, { dayNumber: 1, plannedDays: 3, overdueDays: 0 });
  const last = await taken(leave({ leaveStartDate: d("2026-12-06"), leaveEndDate: d("2026-12-08"), leaveDaysCount: 3 }));
  assert.deepEqual(last.currentVacation, { dayNumber: 3, plannedDays: 3, overdueDays: 0 });
});

test("days: open overdue leave keeps counting and reports overdueDays", async () => {
  const s = await taken(leave({ leaveStartDate: d("2026-12-01"), leaveEndDate: d("2026-12-05"), leaveDaysCount: 5 }));
  assert.equal(s.vacationDaysTaken, 8);
  assert.deepEqual(s.currentVacation, { dayNumber: 8, plannedDays: 5, overdueDays: 3 });
});

test("days: closed early return excludes the return day", async () => {
  const s = await taken(
    leave({ leaveStartDate: d("2026-11-01"), leaveEndDate: d("2026-11-20"), leaveDaysCount: 20, returnedAt: new Date("2026-11-06T10:00:00+03:00"), returnSource: "REQUEST" }),
  );
  assert.equal(s.vacationDaysTaken, 5); // Nov 1..5
  assert.equal(s.history[0].state, "RETURNED_EARLY");
  assert.equal(s.currentVacation, null);
});

test("days: closed late return counts past the planned end", async () => {
  const s = await taken(
    leave({ leaveStartDate: d("2026-11-01"), leaveEndDate: d("2026-11-10"), leaveDaysCount: 10, returnedAt: new Date("2026-11-14T10:00:00+03:00"), returnSource: "MANAGER_REACTIVATE" }),
  );
  assert.equal(s.vacationDaysTaken, 13); // Nov 1..13
  assert.equal(s.history[0].state, "RETURNED");
});

test("days: return on the day after the end date is on time, return on the start date is 0", async () => {
  const onTime = await taken(
    leave({ leaveStartDate: d("2026-11-01"), leaveEndDate: d("2026-11-10"), returnedAt: new Date("2026-11-11T09:00:00+03:00"), returnSource: "REQUEST" }),
  );
  assert.equal(onTime.vacationDaysTaken, 10);
  assert.equal(onTime.history[0].state, "RETURNED");
  const sameDay = await taken(
    leave({ leaveStartDate: d("2026-11-01"), leaveEndDate: d("2026-11-10"), returnedAt: new Date("2026-11-01T12:00:00+03:00"), returnSource: "REQUEST" }),
  );
  assert.equal(sameDay.vacationDaysTaken, 0);
});

test("days: future approved leave counts 0 and is Upcoming", async () => {
  const s = await taken(leave({ leaveStartDate: d("2026-12-09"), leaveEndDate: d("2026-12-15"), leaveDaysCount: 7 }));
  assert.equal(s.vacationDaysTaken, 0);
  assert.equal(s.currentVacation, null);
  assert.equal(s.history[0].state, "UPCOMING");
});

test("days: multiple leaves are summed; pending/rejected/other users are ignored", async () => {
  const s = await taken(
    leave({ id: "a", leaveStartDate: d("2026-10-29"), leaveEndDate: d("2026-11-30"), leaveDaysCount: 33, returnedAt: NOW }),
    leave({ id: "b", leaveStartDate: d("2026-12-01"), leaveEndDate: d("2026-12-20"), leaveDaysCount: 20 }), // open: 8
    leave({ id: "c", leaveStartDate: d("2027-01-01"), leaveEndDate: d("2027-01-05"), leaveDaysCount: 5 }), // future
    leave({ id: "d", status: "PENDING" }),
    leave({ id: "e", status: "REJECTED" }),
    leave({ id: "f", userId: "rep2" }),
  );
  assert.equal(s.vacationDaysTaken, 41);
  assert.equal(s.history.length, 3);
  assert.deepEqual(s.history.map((h) => h.id), ["c", "b", "a"], "newest first");
});

test("days: reps with no leave get 0 / null (bulk map has an entry per id)", async () => {
  reset();
  db.requests = [leave()];
  const map = await vacation.getVacationStatsMap(["rep", "rep2"], { now: NOW });
  assert.equal(map.get("rep2").vacationDaysTaken, 0);
  assert.equal(map.get("rep2").currentVacation, null);
  assert.equal("history" in map.get("rep2"), false);
});

test("days: Riyadh midnight edge - 22:00Z is already the next Riyadh day", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2026-12-08"), leaveEndDate: d("2026-12-10"), leaveDaysCount: 3 })];
  const late = new Date("2026-12-08T22:00:00Z"); // Riyadh 2026-12-09 01:00
  const s = (await vacation.getVacationStatsMap(["rep"], { now: late })).get("rep");
  assert.equal(s.vacationDaysTaken, 2);
  // closed at 21:30Z on Nov 5 = Riyadh Nov 6 00:30 -> return day is Nov 6
  const c = (await taken(
    leave({ leaveStartDate: d("2026-11-01"), leaveEndDate: d("2026-11-20"), returnedAt: new Date("2026-11-05T21:30:00Z"), returnSource: "REQUEST" }),
  ));
  assert.equal(c.vacationDaysTaken, 5);
});

test("manager list attaches status + day counts without per-user queries", async () => {
  reset();
  db.requests = [leave({ leaveStartDate: d("2026-12-05"), leaveEndDate: d("2026-12-20"), leaveDaysCount: 16 })];
  let calls = 0;
  const orig = fake.request.findMany;
  fake.request.findMany = async (a) => { calls++; return orig(a); };
  await vacation.getVacationStatsMap(["rep", "rep2", "sup"], { now: NOW });
  fake.request.findMany = orig;
  assert.equal(calls, 1);
});
