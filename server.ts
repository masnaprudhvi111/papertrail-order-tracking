import { app, database } from "./api.ts";
const db = database(process.env.DB_FILE ?? "papertrail.sqlite");
for (const staff of [true, false]) {
  const port = staff ? 3000 : 3001;
  app(db, staff).listen(port, "127.0.0.1", () =>
    console.log(
      (staff ? "Operations" : "Customer") + " http://127.0.0.1:" + port,
    ),
  );
}
