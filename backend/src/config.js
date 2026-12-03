const env = process.env;

if (env.TURSO_DATABASE_URL && !env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set when a remote database is used");
}

export const config = {
  port: Number(env.PORT) || 3000,
  dbUrl: env.TURSO_DATABASE_URL || "file:local.db",
  dbToken: env.TURSO_AUTH_TOKEN,
  jwtSecret: env.JWT_SECRET || "dev-secret", // dev only: the check above blocks this in production
  // trailing slashes removed so "https://app.vercel.app/" still matches the browser's Origin header
  origins: (env.FRONTEND_URL || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean),
};
