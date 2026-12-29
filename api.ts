import express from "express";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  type Order,
  TODAY,
  command,
  Conflict,
  transition,
  describe,
  queue,
} from "./rules.ts";

export function database(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS orders(
 reference TEXT PRIMARY KEY, customerName TEXT NOT NULL,email TEXT NOT NULL,service TEXT NOT NULL,
 receivedOn TEXT NOT NULL,stage TEXT NOT NULL,stageSince TEXT NOT NULL,neededBy TEXT,heldFrom TEXT,holdReason TEXT,
 version INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS history(
 id INTEGER PRIMARY KEY,reference TEXT REFERENCES orders(reference),actor TEXT,previous TEXT,current TEXT,reason TEXT,changedAt TEXT,businessDate TEXT);`);
  const insert = db.prepare(
    `INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,0) ON CONFLICT(reference) DO NOTHING`,
  );
  transaction(db, () => {
    for (const o of JSON.parse(readFileSync("orders.json", "utf8"))) {
      insert.run(
        o.reference,
        o.customerName,
        o.email.trim().toLowerCase(),
        o.service,
        o.receivedOn,
        o.stage,
        o.stageSince,
        o.neededBy,
        o.heldFrom,
        o.holdReason,
      );
    }
  });
  return db;
}
function transaction(db: DatabaseSync, work: () => void) {
  db.exec("BEGIN IMMEDIATE");
  try {
    work();
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function app(db: DatabaseSync, staff = false) {
  const api = express();
  api.use(
    "/api",
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    express.json({ limit: "8kb" }),
  );
  api.post("/api/track", (req, res) => {
    const input = z
      .strictObject({
        reference: z.string().trim().toUpperCase().max(40),
        email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
      })
      .safeParse(req.body);
    const order =
      input.success &&
      db
        .prepare(
          "SELECT reference,stage,service FROM orders WHERE reference=? AND email=?",
        )
        .get(input.data.reference, input.data.email);
    if (!order)
      return res
        .status(404)
        .json({ error: "Check your reference and email and try again." });
    res.json(order);
  });
  if (staff) {
    api.get("/api/orders", (_req, res) => {
      const orders = (
        db.prepare("SELECT * FROM orders ORDER BY reference").all() as Order[]
      ).map((o) => describe(o));
      res.json({ today: TODAY, orders, top: queue(orders) });
    });
    api.get("/api/orders/:ref/history", (req, res) => {
      res.json(
        db
          .prepare("SELECT * FROM history WHERE reference=? ORDER BY id DESC")
          .all(req.params.ref),
      );
    });
    api.post("/api/orders/:ref", (req, res) => {
      const input = command.safeParse(req.body);
      if (!input.success)
        return res
          .status(400)
          .json({
            error:
              "Invalid change. Check name, action, version and hold reason.",
          });
      const c = input.data;
      transaction(db, () => {
        const o = db
          .prepare("SELECT * FROM orders WHERE reference=?")
          .get(req.params.ref) as Order | undefined;
        if (!o) throw new Conflict("Unknown order.");
        const next = transition(o, c);
        db.prepare(
          "UPDATE orders SET stage=?,stageSince=?,heldFrom=?,holdReason=?,version=version+1 WHERE reference=?",
        ).run(next.stage, TODAY, next.heldFrom, next.holdReason, o.reference);
        db.prepare(
          "INSERT INTO history(reference,actor,previous,current,reason,changedAt,businessDate) VALUES(?,?,?,?,?,?,?)",
        ).run(
          o.reference,
          c.actor,
          o.stage,
          next.stage,
          next.holdReason ?? o.holdReason,
          new Date().toISOString(),
          TODAY,
        );
      });
      res.json({ ok: true });
    });
  }
  api.use("/api", (_req, res) => {
    res.status(404).json({ error: "Unknown endpoint." });
  });
  api.use(express.static("dist"));
  api.use(((err, req, res, next) => {
    if (err instanceof Conflict)
      return res.status(409).json({ error: err.message });
    if (err.status === 400 || err.status === 413)
      return res.status(err.status).json({ error: "Invalid request body." });
    console.error(err);
    res
      .status(500)
      .json({ error: "Unable to process request. Please refresh." });
  }) as express.ErrorRequestHandler);
  return api;
}
