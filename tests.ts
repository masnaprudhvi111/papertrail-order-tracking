import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { app, database } from "./api.ts";
import {
  addDays,
  describe,
  queue,
  type Order,
  steps,
  transition,
} from "./rules.ts";
import { readFileSync } from "node:fs";
const seed: Order[] = JSON.parse(readFileSync("orders.json", "utf8")).map(
  (o: Order) => ({ ...o, version: 0 }),
);
const rows = seed.map((o) => describe(o, "2027-01-11"));
test("Day one follows receipt, even on weekends, across years and on holidays", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-01-02", 1), "2027-01-04");
  assert.equal(addDays("2027-01-08", 2), "2027-01-12");
  assert.deepEqual(
    rows.map((o) => o.due.slice(-2)),
    ["07", "11", "12", "18", "30", "15", "13", "13", "06", "08", "22", "08"],
  );
});
test("Inclusive risk window, ongoing holds and closed orders", () => {
  assert.deepEqual(
    rows.map((o) => o.risk),
    [
      "Late",
      "At risk",
      "At risk",
      "On track",
      "Complete",
      "On track",
      "At risk",
      "At risk",
      "Late",
      "Late",
      "On track",
      "Late",
    ],
  );
  assert.equal(describe(seed[2], "2027-01-08").risk, "At risk");
  assert.equal(describe(seed[2], "2027-01-07").risk, "On track");
});
test("Top ten uses customer urgency, breaks ties deterministically and skips delivered", () => {
  assert.deepEqual(
    queue([...rows].reverse()),
    [9, 1, 12, 10, 2, 3, 7, 8, 11, 6].map((n) => "PT-" + (1000 + n)),
  );
  assert.deepEqual(queue([rows[4]]), []);
});
test("Every open stage advances once or resumes exactly where held", () => {
  for (const [i, stage] of steps.slice(0, 4).entries()) {
    const o = { ...seed[0], stage };
    const who = { actor: "Sam", version: 0 };
    assert.equal(
      transition(o, { ...who, action: "advance" }).stage,
      steps[i + 1],
    );
    const held = transition(o, { ...who, action: "hold", reason: "Checking" });
    assert.deepEqual(
      transition({ ...o, ...held }, { ...who, action: "resume" }),
      { stage, heldFrom: null, holdReason: null },
    );
  }
});
async function fixture(t: import("node:test").TestContext, staff = true) {
  const db = database(":memory:");
  const server = app(db, staff).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    db.close();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  return (path: string, body?: unknown) =>
    fetch(
      "http://127.0.0.1:" + address.port + "/api/" + path,
      body
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
}
test("Public API normalizes inputs and hides notes, contact details and staff routes", async (t) => {
  const call = await fixture(t, false);
  assert.deepEqual(
    await (
      await call("track", {
        reference: " pt-1003 ",
        email: " MEI.tanaka@example.com ",
      })
    ).json(),
    { reference: "PT-1003", stage: "RECEIVED", service: "FINGERPRINT" },
  );
  const lookup = (reference: string) =>
    call("track", { reference, email: "lucas.pereira@example.com" });
  assert.deepEqual(Object.keys(await (await lookup("PT-1004")).json()).sort(), [
    "reference",
    "service",
    "stage",
  ]);
  assert.equal((await lookup("PT-1001")).status, 404);
  assert.deepEqual(
    await (await lookup("PT-1001")).json(),
    await (await lookup("missing")).json(),
  );
  assert.equal((await call("orders")).status, 404);
  assert.equal(
    (
      await call("orders/PT-1004", {
        action: "resume",
        version: 0,
        actor: "Sam",
      })
    ).status,
    404,
  );
});
test("Bad input and invalid direct moves never write history", async (t) => {
  const call = await fixture(t);
  const c = { actor: "Sam", version: 0, action: "advance" };
  for (const extra of [
    { actor: " " },
    { stage: "DELIVERED" },
    { action: "hold" },
    { action: "hold", reason: "  " },
    { action: "skip" },
    { version: "0" },
  ])
    assert.equal(
      (await call("orders/PT-1001", { ...c, ...extra })).status,
      400,
    );
  for (const [id, action] of [
    [1, "resume"],
    [4, "advance"],
    [4, "hold"],
    [5, "advance"],
    [5, "hold"],
    [5, "resume"],
  ] as const) {
    const path = "orders/PT-100" + id;
    assert.equal(
      (
        await call(path, {
          ...c,
          action,
          ...(action === "hold" ? { reason: "x" } : {}),
        })
      ).status,
      409,
    );
    assert.deepEqual(await (await call(path + "/history")).json(), []);
  }
});
test("One stale writer loses, history survives resume, original deadline stays", async (t) => {
  const call = await fixture(t),
    path = "orders/PT-1003";
  const hold = { actor: " Kim ", action: "hold", reason: " Scan ", version: 0 };
  const results = await Promise.all([call(path, hold), call(path, hold)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    (await call(path, { actor: "Kim", action: "resume", version: 1 })).status,
    200,
  );
  const order = (await (await call("orders")).json()).orders[2];
  assert.equal(order.stage, "RECEIVED");
  assert.equal(order.holdReason, null);
  assert.equal(order.due, "2027-01-12");
  const log = await (await call(path + "/history")).json();
  assert.equal(log.length, 2);
  assert.equal(log[1].actor, "Kim");
  assert.equal(log[1].reason, "Scan");
  assert.equal(log[0].previous, "ON_HOLD");
});
