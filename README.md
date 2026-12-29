# PaperTrail

A local order tracker built with React, TypeScript, Express, Zod and SQLite. It uses Node's built-in SQLite driver and runs TypeScript directly on the server.

## Run from the project folder

Use Node.js 24 LTS with npm. No external database, accounts or API keys are needed.

```sh
npm ci
npm test
npm start
```

Start builds the client, checks TypeScript and launches both local servers. Leave that terminal open.

- [Operations](http://127.0.0.1:3000) — open a reference, type a name, then advance or pause. Scroll inside the dialog for history. Close and refresh to see edits from another tab.
- [Customer](http://127.0.0.1:3001) — try PT-1003 with mei.tanaka@example.com. Use PT-1004 and lucas.pereira@example.com to see a paused order.

Use the exact ports above. The client picks the view by port and the server independently controls which endpoints exist. Both bind to loopback. Keep the operations server private. There is no staff authentication in this exercise.

## How it works

1. On startup, api.ts creates the orders and history tables in papertrail.sqlite. Each reference is inserted only if missing. Restarts preserve changes. Stop the servers and rename the database file to keep a backup and start fresh. DB_FILE can point to a different file.
2. rules.ts uses 2027-01-11 as TODAY. Change the default there or set the TODAY environment variable to an ISO date before starting. Use a fresh database for a different simulation. Dates are counted in UTC calendar days, skipping Saturdays and Sundays. Friday receipt means Monday is day one. Public holidays count on weekdays.
3. The dashboard computes deadlines from receipt. A hold does not extend the target because the input has no complete pause history. An open order due before today is late. Today through the second following weekday is at risk, inclusive. Delivered orders leave both groups. Customer dates affect queue rank only.
4. A change sends an action, typed name, current version and a reason for holds. Zod rejects extra fields, empty names and blank reasons. The server determines the next stage. A hold remembers the previous stage. Resume clears the active reason and resets stageSince to the simulation date.
5. SQLite locks the write transaction before reading the order. If two people act on the same version, the second gets HTTP 409. An update and its audit entry commit together or roll back together. History starts at import with no invented events. The displayed business date follows the simulation and the separate timestamp records actual UTC time.
6. Customer lookup matches a trimmed, case-insensitive reference and email together. A mismatch gives the same message for either field. Only reference, service and stage leave the lookup endpoint. The page avoids promising a delivery date or exposing operational targets, staff names, history or hold notes.

## Import decisions and quick checks

- Keep the original JSON intact. Normalize Mei's email when inserting. Flag matching normalized email, service and receipt date for review. PT-1007 and PT-1008 remain independent because references differ.
- PT-1009 has a known previous stage and no recorded reason. Flag the omission and allow a return to Documents checked. Every new hold needs a reason.
- A clean run has 12 rows, 11 open, 4 late, 4 at risk and 2 held. Late plus On hold finds only PT-1009. PT-1006 was received on Saturday and is due 15 January.
- Tests use temporary in-memory databases. They exercise date boundaries, ranking, every open stage, illegal HTTP requests, privacy, stale updates and history.

## The morning queue

Take up to ten open orders with the earliest of the service due date and the customer's needed-by date. Break ties by longest time in the current stage, then reference for a stable order. This puts overdue work first when its effective date is earliest and surfaces tight customer deadlines without changing the service target. Noah needs his document on 14 January even though the target is 22 January. Held orders qualify because a follow-up can unblock them. The queue refreshes after changes and filters apply within the ten.

A hold waiting on an external agency could occupy a slot every morning even after someone followed up yesterday. I would ask the lead which holds staff can act on, when a follow-up becomes useful again and whether success means more completions or fewer missed customer dates.

## Learning and AI disclosure

TypeScript, Zod and Node's SQLite API were new to the applicant. The example to study is the Zod action schema in rules.ts alongside the invalid-request tests. A subtle point is that TypeScript types disappear at runtime. A caller can still send an unexpected stage. A strict Zod object rejects that field before the database changes. Trimming before checking length also matters for whitespace-only reasons.

ChatGPT/Codex generated the implementation, tests, documentation and captioned demonstration. The assistant ran the tests and checked both pages in Chromium, including a hold, a private customer lookup, resume and advance. The initial client inferred the next stage from the display labels' object order. That could drift from the workflow. The final client uses the server-provided next stage.

The assisted build and checks took roughly 10–15 minutes of elapsed session time. Personal study, independent checks and recording time have not been counted. Before submission the applicant should add their actual learning experience, what confused them, what they personally verified and their total time.

## Limits and next steps

This is a local demo for the supplied dataset. The importer assumes the supplied schema and valid ISO dates. It has no general import repair screen. There is no login, email verification, throttling or automatic cross-tab refresh. A production release needs staff access controls, customer verification and rate limiting before public deployment. A next-follow-up date for holds would improve the queue.
