import { config } from "./src/config.js";
import { createApp } from "./src/app.js";
import { migrate } from "./src/db/migrate.js";

const ready = migrate();
ready.catch((e) => { console.error("Database setup failed", e); process.exit(1); });

const server = createApp(ready).listen(config.port, () => console.log(`API up on :${config.port}`));
// Render's proxy keeps connections open for ~60s. Staying above that avoids random 502 errors.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

process.on("unhandledRejection", (e) => console.error("Unhandled rejection", e));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
