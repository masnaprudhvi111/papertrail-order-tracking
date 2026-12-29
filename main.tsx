import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  LayoutList,
  ListOrdered,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  PauseCircle,
  AlertTriangle,
  Inbox,
  Search,
  ChevronRight,
  X,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import type { Row } from "./rules.ts";
import "./style.css";

const stages = {
  RECEIVED: "Received",
  DOCS_CHECKED: "Documents checked",
  SUBMITTED: "Submitted",
  ISSUED: "Issued",
  DELIVERED: "Delivered",
  ON_HOLD: "On hold",
};
const services = {
  POLICE_CERT: "Police certificate",
  FINGERPRINT: "Fingerprinting",
  APOSTILLE: "Apostille",
};
const messages = {
  RECEIVED: "We’ve received your order. We’ll check your documents next.",
  DOCS_CHECKED:
    "We’ve checked your documents and will submit your application next.",
  SUBMITTED:
    "Your application has been submitted. We’re waiting for the document to be issued.",
  ISSUED: "Your document has been issued. We’re arranging delivery.",
  DELIVERED: "Your document has been delivered.",
  ON_HOLD:
    "Your order is paused. Please contact support with your reference to check what’s needed.",
};
type Data = { today: string; orders: Row[]; top: string[] };
type Event = {
  id: number;
  actor: string;
  previous: Row["stage"];
  current: Row["stage"];
  reason: string | null;
  changedAt: string;
  businessDate: string;
};
function date(d: string) {
  return new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
function Brand() {
  return (
    <strong className="brand">
      <Layers />
      PaperTrail
    </strong>
  );
}
function Customer() {
  const [result, set] =
    useState<Pick<Row, "reference" | "service" | "stage">>();
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <main className="customer">
      <Brand />
      <section>
        <h1>Track your order</h1>
        <p>Use the details from your confirmation email.</p>
        <form
          onChange={() => {
            set(undefined);
            fail("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            wait(true);
            fail("");
            set(undefined);
            try {
              set(await request("track", body));
            } catch (e) {
              fail((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Order reference
            <input
              disabled={busy}
              name="reference"
              placeholder="PT-1001"
              required
            />
          </label>
          <label>
            Email address
            <input
              disabled={busy}
              type="email"
              name="email"
              required
              placeholder="you@example.com"
            />
          </label>
          <button disabled={busy}>
            Check status <ArrowRight />
          </button>
        </form>
        <p role="alert">{error}</p>
        {result && (
          <article aria-live="polite">
            <small>
              {result.reference} · {services[result.service]}
            </small>
            <h2>{stages[result.stage]}</h2>
            {messages[result.stage]}
          </article>
        )}
      </section>
    </main>
  );
}
function Details({
  o,
  close,
  reload,
}: {
  o: Row;
  close: () => void;
  reload: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [events, set] = useState<Event[]>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [actor, name] = useState(sessionStorage.actor || ""),
    [reason, why] = useState("");
  const path = "orders/" + o.reference;
  useEffect(() => {
    dialog.current?.showModal();
    request<Event[]>(path + "/history")
      .then(set)
      .catch(() => fail("Could not load history."));
  }, [path]);
  async function change(action: string) {
    wait(true);
    fail("");
    try {
      await request(path, {
        actor,
        version: o.version,
        action,
        ...(action === "hold" ? { reason } : {}),
      });
      sessionStorage.actor = actor.trim();
      why("");
    } catch (e) {
      fail((e as Error).message);
      wait(false);
      return;
    }
    await reload();
    wait(false);
  }
  const held = o.stage === "ON_HOLD";
  return (
    <dialog ref={dialog} onCancel={close}>
      <header>
        <b>{o.reference}</b>
        <button className="plain" aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      <h2>{o.customerName}</h2>
      {services[o.service]} · {o.email}
      <article>
        <b>{stages[o.stage]}</b> since {date(o.stageSince)}
        <p>
          Received {date(o.receivedOn)} · Due {date(o.due)}
        </p>
        Needed by {o.neededBy ? date(o.neededBy) : "—"}
        {held && (
          <p>
            Paused at {stages[o.heldFrom!]} ·{" "}
            {o.holdReason || "Missing reason in import"}
          </p>
        )}
      </article>
      {o.stage !== "DELIVERED" && (
        <>
          <label>
            Your name
            <input
              maxLength={80}
              value={actor}
              onChange={(e) => name(e.target.value)}
              placeholder="Required for history"
            />
          </label>
          <button
            disabled={busy || !actor.trim()}
            onClick={() => change(held ? "resume" : "advance")}
          >
            {held
              ? "Resume at " + stages[o.heldFrom!]
              : "Move to " +
                Object.values(stages)[
                  Object.keys(stages).indexOf(o.stage) + 1
                ]}{" "}
            <ArrowRight />
          </button>
          {!held && (
            <>
              <label>
                Hold reason
                <input
                  maxLength={500}
                  value={reason}
                  onChange={(e) => why(e.target.value)}
                  placeholder="Required to pause this order"
                />
              </label>
              <button
                className="secondary"
                disabled={busy || !actor.trim() || !reason.trim()}
                onClick={() => change("hold")}
              >
                Put on hold
              </button>
            </>
          )}
        </>
      )}
      <p role="alert">{error}</p>
      <h3>Order history</h3>
      {events?.length === 0 && "No changes since import."}
      {events?.map((e) => (
        <div className="event" key={e.id}>
          <b>
            {stages[e.previous]} → {stages[e.current]}
          </b>
          <p>
            {e.actor} · {date(e.businessDate)}
            <br />
            Logged {e.changedAt.slice(0, 19).replace("T", " ")} UTC
          </p>
          {e.reason}
        </div>
      ))}
    </dialog>
  );
}
function Office() {
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [selected, open] = useState("");
  const [top, focus] = useState(false),
    [stage, filter] = useState(""),
    [risk, flag] = useState(""),
    [q, search] = useState("");
  async function reload() {
    try {
      set(await request<Data>("orders"));
      fail("");
    } catch {
      fail("Unable to refresh orders. Retry before editing.");
      open("");
    }
  }
  useEffect(() => {
    void reload();
  }, []);
  function view(priority: boolean, s = "", r = "") {
    focus(priority);
    filter(s);
    flag(r);
    search("");
  }
  const orders = data?.orders ?? [],
    current = orders.find((o) => o.reference === selected);
  const visible = (
    top
      ? (data?.top.map((ref) => orders.find((o) => o.reference === ref)!) ?? [])
      : orders
  ).filter(
    (o) =>
      (!stage || o.stage === stage) &&
      (!risk ||
        o.risk === risk ||
        (risk === "Open" && o.stage !== "DELIVERED")) &&
      (o.reference + " " + o.customerName)
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const stats = [
    {
      title: "Open orders",
      count: orders.filter((o) => o.stage !== "DELIVERED").length,
      icon: Inbox,
    },
    {
      title: "Late",
      count: orders.filter((o) => o.risk === "Late").length,
      icon: AlertTriangle,
      r: "Late",
    },
    {
      title: "At risk",
      count: orders.filter((o) => o.risk === "At risk").length,
      icon: Clock3,
      r: "At risk",
    },
    {
      title: "On hold",
      count: orders.filter((o) => o.stage === "ON_HOLD").length,
      icon: PauseCircle,
      s: "ON_HOLD",
    },
  ];
  return (
    <>
      <aside>
        <Brand />
        <small>OPERATIONS</small>
        <button className={!top ? "active" : ""} onClick={() => view(false)}>
          <LayoutList />
          All orders
        </button>
        <button className={top ? "active" : ""} onClick={() => view(true)}>
          <ListOrdered />
          Morning queue
        </button>
        <a href="http://127.0.0.1:3001/" target="_blank" rel="noreferrer">
          Customer portal <ArrowUpRight />
        </a>
      </aside>
      <main className="office">
        <header>
          <h1>{top ? "Morning queue" : "All orders"}</h1>
          <span>
            <CalendarDays />
            {data && date(data.today)}
            <button className="plain" aria-label="Refresh" onClick={reload}>
              <RefreshCw />
            </button>
          </span>
        </header>
        {error && <p role="alert">{error}</p>}
        {top ? (
          <article>
            Up to 10 open orders, earliest deadline first. An earlier customer
            date takes priority. Follow up on holds.
          </article>
        ) : (
          <div className="stats">
            {stats.map(({ title, count, icon: Icon, r, s }, i) => (
              <button
                key={title}
                onClick={() => view(false, s, i === 0 ? "Open" : r)}
              >
                <Icon />
                <div>
                  {title}
                  <strong>{count}</strong>
                </div>
              </button>
            ))}
          </div>
        )}
        <section>
          <div className="tools">
            <span>
              <Search />
              <input
                placeholder="Search name or reference"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </span>
            <select
              aria-label="Stage"
              value={stage}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All stages</option>
              {Object.entries(stages).map(([s, label]) => (
                <option value={s} key={s}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Deadline"
              value={risk}
              onChange={(e) => flag(e.target.value)}
            >
              <option value="">All deadlines</option>
              {["Open", "Late", "At risk", "On track", "Complete"].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <button className="plain" onClick={() => view(top)}>
              Reset
            </button>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {(top
                    ? [
                        "Rank",
                        "Order",
                        "Customer",
                        "Stage",
                        "Prioritised by",
                        "Status",
                        "",
                      ]
                    : [
                        "Order",
                        "Customer",
                        "Service",
                        "Stage",
                        "Due date",
                        "Status",
                        "",
                      ]
                  ).map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((o) => (
                  <tr key={o.reference} onClick={() => open(o.reference)}>
                    {top && <td>#{data!.top.indexOf(o.reference) + 1}</td>}
                    <td>
                      <button className="link">{o.reference}</button>
                    </td>
                    <td>
                      <b>{o.customerName}</b>
                      {orders.some(
                        (x) =>
                          x.reference !== o.reference &&
                          x.email === o.email &&
                          x.service === o.service &&
                          x.receivedOn === o.receivedOn,
                      ) && <em>Possible duplicate</em>}
                    </td>
                    {!top && <td>{services[o.service]}</td>}
                    <td>
                      <span className={o.stage}>{stages[o.stage]}</span>
                      {o.stage === "ON_HOLD" && !o.holdReason && (
                        <em>Missing reason</em>
                      )}
                    </td>
                    <td>
                      {top
                        ? (o.priorityDate < o.due ? "Needed " : "Due ") +
                          date(o.priorityDate)
                        : date(o.due)}
                    </td>
                    <td>
                      <mark className={o.risk.replace(" ", "")}>{o.risk}</mark>
                    </td>
                    <td>
                      <ChevronRight />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer>
            {data ? visible.length + " orders shown" : "Loading orders…"}
          </footer>
        </section>
        {current && (
          <Details
            key={current.reference + ":" + current.version}
            o={current}
            close={() => open("")}
            reload={reload}
          />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  location.port === "3000" ? <Office /> : <Customer />,
);
