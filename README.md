# PaperTrail

PaperTrail helps an operations team decide which document orders to work on first. Customers can check progress with their reference and email. The app uses React, TypeScript, Express, Zod and SQLite.

[Download the captioned walkthrough (3 min 20 sec)](demo/PaperTrail-demo.mp4?raw=true) · [Order rules](rules.ts) · [API and database](api.ts) · [Tests](tests.ts)

The video shows the morning queue at 0:50, a hold and customer lookup at 1:10, and the code behind stage changes at 2:30.

## Run locally

Use Node.js 24 with npm. From the project folder, run these commands in order.

```sh
npm ci
npm test
npm start
```

The last command checks TypeScript, builds the frontend and starts both servers. Keep that terminal open. No database setup or API keys are needed.

| Page | Try this |
| --- | --- |
| [Operations](http://127.0.0.1:3000) | Filter by **Late** and **On hold** together to find PT-1009. Open a reference and enter a name to make a change. |
| [Customer](http://127.0.0.1:3001) | Look up PT-1003 with `mei.tanaka@example.com`. Try PT-1004 with `lucas.pereira@example.com` to see a paused order. |

Use these ports. The React client chooses the page by port. The customer server only exposes the tracking API. Both servers listen on the local machine. Keep the operations server private because this exercise uses typed names without authentication.

## Dates and sample data

- The default date is Monday 11 January 2027. Change `TODAY` in [rules.ts](rules.ts) or set the `TODAY` environment variable to an ISO date before startup.
- Day one is the first weekday **after** receipt. Saturdays and Sundays are skipped. Public holidays on weekdays count. The targets are 10 weekdays for a police certificate, 7 for an apostille and 3 for fingerprinting.
- Late means an open order is past its due date. At risk includes today through the second following weekday. A delivered order leaves both groups. Holds keep the original deadline because the input lacks a complete pause history.
- The import trims and lowercases emails. PT-1007 and PT-1008 share an email, service and receipt date. Their references differ, so the app flags them for review and keeps both.
- PT-1009 arrived on hold with no reason. Staff see a warning and can resume at Documents checked. Every new hold needs a nonblank reason.
- A clean start has 12 orders, 11 open, 4 late, 4 at risk and 2 held. A held order can also be late. Tests run against temporary databases so they leave the local data alone.

## The morning queue

I picked the earlier of the service due date and the customer's requested date for each open order. The first ten dates win. Ties go to the order waiting longest in its current stage, then to the lower reference. Noah needs his certificate on 14 January, eight days before the service target. His order moves ahead of Tom's, due on 15 January. The dashboard still measures lateness against the service target.

I included held orders because a call might unblock one. That choice can waste a slot every morning if an agency has already promised a reply next week. I would ask the lead which holds the team can act on and when a follow-up becomes worthwhile.

## How a change works

1. React sends an action, staff name, current version and, for a hold, a reason. Zod rejects invalid fields and blank input. The server determines the next stage.
2. A SQLite write transaction reads the order and checks its version. If two people edit the same version, the second request gets HTTP 409. Close the dialog, refresh and reopen the order before retrying.
3. A hold remembers the previous stage. Resuming clears the active reason, returns to that stage and resets the stage start date. Delivery is final.
4. The order and its history entry are saved together. The log records the simulated business date and the actual UTC timestamp. History starts with changes made in the app.
5. Customer lookup matches both reference and email, ignoring case and surrounding spaces. A mismatch gives one generic message. The response contains only reference, service and stage. Internal notes and staff names stay private.

## What I learned and checked

Node's SQLite API was new to me. I learned how the import and live database work together by following PT-1003 from the sample data through the dashboard and the customer page. The part that can be confusing is why [orders.json](orders.json) says Received even after delivery. The import uses `ON CONFLICT(reference) DO NOTHING`. It fills in missing orders on startup and leaves existing rows in `papertrail.sqlite` alone.

To try the original data again, stop the app and start it with a different `DB_FILE` path. The default database stays intact.

### AI assistance

I used ChatGPT/Codex to generate the implementation, tests, documentation and captioned demo. One issue in the first version was that the React button worked out the next stage from the order of display labels. Changing the labels' order could then mislead staff. The revised button uses the next stage returned by the server.

I installed the dependencies on Windows, ran all seven tests and started both pages. I put PT-1003 on hold, checked the customer view, resumed the order, advanced it and reviewed its history. After delivery I confirmed that PT-1003 left the morning queue and PT-1004 entered it.

**Time estimate.** Roughly one hour elapsed from the initial assisted build through local testing, review and submission preparation. This is an estimate of the session, including AI assistance. Personal coding time and recording time were not tracked separately.

## Limits and next steps

The importer assumes the supplied schema and valid dates. The app does not automatically refresh other tabs. Before deploying it I would add staff authentication, stronger customer verification and request limits. For the queue, I would test a next-follow-up date for holds with the operations lead.
