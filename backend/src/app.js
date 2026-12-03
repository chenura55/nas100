import express from "express";
import cors from "cors";
import compression from "compression";
import { config } from "./config.js";
import { securityHeaders, noStore } from "./middleware/security.js";
import { notFound, errorHandler } from "./middleware/errors.js";
import authRoutes from "./routes/auth.js";
import tradeRoutes from "./routes/trades.js";
import habitRoutes from "./routes/habits.js";
import checkinRoutes from "./routes/checkins.js";

// `ready` is the database migration promise: the server starts listening immediately (so Render sees it as healthy),
// and API calls simply wait until the tables are ready.
export function createApp(ready) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Render sits behind a proxy, so req.ip is the real visitor

  app.use(securityHeaders);
  app.use(compression());
  app.use(cors({
    origin: config.origins.length ? config.origins : true,
    maxAge: 86400, // browsers remember the preflight for a day, so fewer OPTIONS round trips
  }));
  app.use(express.json({ limit: "200kb" }));

  // Wake-up / uptime checks. No database work, so it answers instantly even on a cold start.
  app.get("/health", (_, res) => res.json({ ok: true }));
  app.get("/", (_, res) => res.send("NAS100 journal API running"));

  app.use("/api", noStore, (req, res, next) => ready.then(() => next(), next));
  app.use("/api/auth", authRoutes);
  app.use("/api/trades", tradeRoutes);
  app.use("/api/habits", habitRoutes);
  app.use("/api/checkins", checkinRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
