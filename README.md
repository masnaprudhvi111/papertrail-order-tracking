# PaperTrail

PaperTrail helps staff track document orders and choose which ten to work on first. Customers can check their order using their reference and email address.

Built with React, TypeScript, Express, Zod and SQLite.

## Run the app and tests

Use Node.js 24 with npm. From the project folder, run these three commands in order.

```sh
npm ci
npm test
npm start
```

Leave the terminal open. SQLite creates the database on the first run. The tests use separate temporary databases.

- [Operations dashboard](http://127.0.0.1:3000) — select **Late** and **On hold** together to find PT-1009.
- [Customer portal](http://127.0.0.1:3001) — try PT-1003 with `mei.tanaka@example.com`.

## Decisions about the rules and data

- The default date is Monday 11 January 2027. Change `TODAY` in [rules.ts](rules.ts) or set the `TODAY` environment variable before starting the app.
- Counting begins on the first weekday after receipt. Weekends are skipped and weekday holidays count. The targets are 10 working days for police certificates, 7 for apostilles and 3 for fingerprinting.
- An open order is late if its due date has passed. It is at risk if it is due today or within the next two working days. A hold keeps the original deadline because the sample lacks a complete history of pauses. Delivered orders leave both groups.
- PT-1007 and PT-1008 have the same email, service and receipt date. Their references differ, so both stay visible with a possible duplicate warning.
- PT-1009 arrived on hold without a reason. Staff see a warning and can resume at Documents checked. The app records new changes and leaves earlier history unknown. Resuming a hold starts a new period in the previous stage.
- Customers see only the reference, service and stage with a plain-language explanation. Staff names, notes, hold reasons and history stay private.

## Part 2 — How the morning queue picks ten orders

For each open order, I use the earlier of the service deadline and the date the customer needs the document. The ten earliest dates get priority. Ties go to the order waiting longest in its current stage, then to the lower reference.

Noah needs his certificate on 14 January, even though the service deadline is 22 January. That puts him ahead of Tom, whose order is due on 15 January. The dashboard still uses the service deadline to measure lateness.

Held orders qualify because a call might unblock them. This can waste a slot every morning if an agency has already promised a reply next week. I would ask the operations lead which holds staff can act on and how soon a second follow-up is useful.

## What I learned using Zod and SQLite

### Why a blank hold reason could pass validation

Zod was new to me. I learned how it validates requests by trying the hold form and running the invalid request cases in [tests.ts](tests.ts). One detail I had to work out was why a blank-looking reason could still pass `.min(1)`. A single space counts as one character.

The hold rule in [rules.ts](rules.ts) uses `z.string().trim().min(1).max(500)`. Trimming first turns spaces into an empty string, so the server rejects the request. Only the hold action requires a reason. Staff can resume an order without typing the same reason again.

### Matching customer emails

Mei’s email in [orders.json](orders.json) has capital letters and a trailing space. An exact comparison with the address I typed would fail. The app trims and lowercases the email during import and lookup. I checked that `mei.tanaka@example.com` worked for PT-1003.

### Keeping changes in SQLite

I delivered PT-1003 through the dashboard. Its stage in the original JSON is still Received. The JSON supplies the starting data, and SQLite stores each update. On startup, `ON CONFLICT(reference) DO NOTHING` skips existing references so the import cannot reset an order.

## AI assistance and checks

I used ChatGPT and Codex to help write the app, tests and README. This was especially useful for working out how to reject blank hold reasons with Zod and how to prevent two staff members from advancing the same order at the same time.

In the first AI-generated version, React picked the next stage based on the order of the labels in a list. Rearranging those labels could make the button show the wrong stage. The button now uses the next stage returned by the server.

I ran all seven tests on Windows and checked both pages. I put PT-1003 on hold and confirmed that the customer could see the status but not the internal reason. I then resumed it, checked its history and marked it as delivered. PT-1004 took its place in the morning queue.

## What remains and time spent

I spent about 4 hours on the assignment, including setup, testing and review.

Staff currently type their names to record changes. Before deploying the app, I’d add staff sign-in, stronger customer verification and limits on repeated lookups. I’d also let staff set a follow-up date so a blocked order doesn’t take up a spot in the queue every morning.
