import { db } from "./client.js";

// Columns added over time. Existing databases get only the ones they are missing.
const TRADE_COLUMNS = {
  sl_points: "REAL", tp_points: "REAL", planned_rr: "REAL", mfe: "REAL", mae: "REAL", session: "TEXT", timeframe: "TEXT",
  risk_pct: "REAL", fees: "REAL", followed_plan: "TEXT", mistake: "TEXT", rating: "INTEGER", screenshot: "TEXT",
  trade_type: "TEXT DEFAULT 'forward'", confluences: "TEXT",
  entry_pattern: "TEXT", ny_gap_time: "TEXT", retracement: "INTEGER", sl_pd_array: "TEXT", ath: "INTEGER", inside_bar: "INTEGER",
  inside_bar_tf: "TEXT", inside_bar_bias: "TEXT", invalidation: "INTEGER", invalidation_types: "TEXT", reversal_time: "TEXT",
  reversal_gap_min: "INTEGER", liq_point: "TEXT",
};

// One-time data fixes. Each runs once and is then recorded in _migrations.
const DATA_FIXES = {
  "rename-emotions": [
    "UPDATE trades SET emotion='Neutral' WHERE emotion='Calm'",
    "UPDATE trades SET emotion='Over confident' WHERE emotion='Confident'",
  ],
  "setup-to-entry-pattern": [
    "UPDATE trades SET entry_pattern=setup WHERE entry_pattern IS NULL AND setup IN ('Perfect Man','Late Guest','Ghost Shadow','Left Over Eater')",
  ],
};

export async function migrate() {
  await db.batch([
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
      trade_date TEXT, direction TEXT, outcome TEXT,
      entry_price REAL, exit_price REAL, sl_price REAL, tp_price REAL,
      points REAL, r_multiple REAL, lots REAL, pnl REAL,
      entry_time TEXT, close_time TEXT, duration_min INTEGER,
      setup TEXT, emotion TEXT, notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
    "CREATE INDEX IF NOT EXISTS idx_trades_user ON trades(user_id, entry_time)",
    `CREATE TABLE IF NOT EXISTS habits (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL,
      kind TEXT DEFAULT 'check', unit TEXT, sched_type TEXT DEFAULT 'daily', sched TEXT,
      start_date TEXT NOT NULL, end_date TEXT, skips_per_month INTEGER DEFAULT 2,
      position INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
    "CREATE INDEX IF NOT EXISTS idx_habits_user ON habits(user_id, position)",
    `CREATE TABLE IF NOT EXISTS habit_checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, habit_id INTEGER NOT NULL,
      check_date TEXT NOT NULL, status TEXT NOT NULL, value REAL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(habit_id, check_date))`,
    "CREATE INDEX IF NOT EXISTS idx_checkins_user ON habit_checkins(user_id, check_date)",
    "CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, ran_at TEXT DEFAULT CURRENT_TIMESTAMP)",
  ], "write");

  // One PRAGMA instead of dozens of failing ALTER statements on every start (much faster cold starts on Turso)
  const have = new Set((await db.execute("PRAGMA table_info(trades)")).rows.map((r) => r.name));
  const missing = Object.entries(TRADE_COLUMNS).filter(([c]) => !have.has(c));
  if (missing.length) await db.batch(missing.map(([c, t]) => `ALTER TABLE trades ADD COLUMN ${c} ${t}`), "write");

  const done = new Set((await db.execute("SELECT id FROM _migrations")).rows.map((r) => r.id));
  for (const [id, sqls] of Object.entries(DATA_FIXES)) {
    if (done.has(id)) continue;
    await db.batch([...sqls, { sql: "INSERT INTO _migrations (id) VALUES (?)", args: [id] }], "write");
  }
}
