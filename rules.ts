import { z } from "zod";
export const TODAY = process.env.TODAY ?? "2027-01-11";
z.iso.date().parse(TODAY);
export const targets = { POLICE_CERT: 10, APOSTILLE: 7, FINGERPRINT: 3 };
export const steps = [
  "RECEIVED",
  "DOCS_CHECKED",
  "SUBMITTED",
  "ISSUED",
  "DELIVERED",
] as const;
export type Step = (typeof steps)[number];
export type Order = {
  reference: string;
  customerName: string;
  email: string;
  service: keyof typeof targets;
  receivedOn: string;
  stage: Step | "ON_HOLD";
  stageSince: string;
  neededBy: string | null;
  heldFrom: Step | null;
  holdReason: string | null;
  version: number;
};
export function addDays(day: string, count: number) {
  const d = new Date(day + "T00:00:00Z");
  while (count > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() % 6 !== 0) count--;
  }
  return d.toISOString().slice(0, 10);
}
export function describe(o: Order, today = TODAY) {
  const due = addDays(o.receivedOn, targets[o.service]);
  const risk =
    o.stage === "DELIVERED"
      ? "Complete"
      : due < today
        ? "Late"
        : due <= addDays(today, 2)
          ? "At risk"
          : "On track";
  const priorityDate = o.neededBy && o.neededBy < due ? o.neededBy : due;
  const nextStage =
    o.stage === "ON_HOLD"
      ? o.heldFrom
      : o.stage === "DELIVERED"
        ? null
        : steps[steps.indexOf(o.stage) + 1];
  return { ...o, due, risk, priorityDate, nextStage };
}
export type Row = ReturnType<typeof describe>;
export function queue(rows: Row[]) {
  return rows
    .filter((o) => o.stage !== "DELIVERED")
    .sort(
      (a, b) =>
        a.priorityDate.localeCompare(b.priorityDate) ||
        a.stageSince.localeCompare(b.stageSince) ||
        a.reference.localeCompare(b.reference),
    )
    .slice(0, 10)
    .map((o) => o.reference);
}
const base = {
  actor: z.string().trim().min(1).max(80),
  version: z.number().int().nonnegative(),
};
export const command = z.discriminatedUnion("action", [
  z.strictObject({ ...base, action: z.literal("advance") }),
  z.strictObject({
    ...base,
    action: z.literal("hold"),
    reason: z.string().trim().min(1).max(500),
  }),
  z.strictObject({ ...base, action: z.literal("resume") }),
]);
export class Conflict extends Error {}
export function transition(o: Order, c: z.infer<typeof command>) {
  if (o.version !== c.version)
    throw new Conflict(
      "Order changed. Close, refresh and reopen before trying again.",
    );
  if (o.stage === "DELIVERED")
    throw new Conflict("Delivered orders are closed.");
  let stage: Order["stage"],
    heldFrom: Step | null = null,
    holdReason: string | null = null;
  if (o.stage === "ON_HOLD") {
    if (c.action !== "resume" || !o.heldFrom || o.heldFrom === "DELIVERED")
      throw new Conflict("Resume the original stage first.");
    stage = o.heldFrom;
  } else if (c.action === "hold") {
    stage = "ON_HOLD";
    heldFrom = o.stage;
    holdReason = c.reason;
  } else if (c.action === "advance") {
    stage = steps[steps.indexOf(o.stage) + 1];
  } else throw new Conflict("This order is not on hold.");
  return { stage, heldFrom, holdReason };
}
