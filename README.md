# NasLog: NAS100 Trading Journal

Trading journal with analytics, calendar and a habit tracker.

```
nas100-journal/
├── frontend/                 static site → Vercel
│   ├── index.html            page shell (no inline code)
│   ├── css/styles.css
│   ├── js/
│   │   ├── config.js         ← API URL lives here
│   │   ├── core.js           state, api(), helpers, popups
│   │   ├── analytics.js      stats, filters, charts maths
│   │   ├── views.js          dashboard / calendar / journal / trade form
│   │   ├── gym.js            habit tracker engine + UI
│   │   ├── auth.js           login / register / navigation
│   │   ├── export.js         Excel export (ExcelJS loads only when used)
│   │   ├── render.js         main render()
│   │   └── main.js           boot
│   ├── assets/favicon.svg
│   ├── manifest.webmanifest  "Add to home screen" support
│   └── vercel.json           security + cache headers
└── backend/                  Express API → Render
    ├── server.js             entry point
    └── src/
        ├── app.js            middleware + route wiring
        ├── config.js         env vars (fails fast if JWT_SECRET is missing)
        ├── db/               client + migrations
        ├── middleware/       auth, rate limit, security headers, errors
        ├── routes/           auth, trades, habits, checkins
        ├── services/         trade maths + validation, habit validation
        └── utils/
```

## Deploy

### 1. Turso
```
turso db create nas100-journal
turso db show nas100-journal --url
turso db tokens create nas100-journal
```

### 2. Backend on Render
- Root directory: `backend` · Build: `npm install` · Start: `npm start`
- Env vars: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET`, `FRONTEND_URL`
- Health check path: `/health`
- Tables are created and updated automatically on start. Existing data is kept.

### 3. Frontend on Vercel
- Root directory: `frontend` · Framework: Other
- If your Render URL changes, edit it in `frontend/js/config.js` and in the `preconnect` line of `frontend/index.html`.

## Local
```
cd backend && npm install && npm run dev     # uses local.db when no Turso vars are set
cd frontend && npx serve .                   # or open index.html
```

## What was optimised
**Frontend**
- One 174 KB file split into cached CSS and JS files (the browser re-downloads only what changed).
- ExcelJS (~900 KB) now loads only when you click export.
- Preconnect to fonts, CDN and API. The API gets a wake-up ping while the page loads, which hides most of Render's cold start.
- Boot spinner instead of a blank screen, meta description, Open Graph tags, installable manifest, security headers.

**Backend**
- Cold start: one `PRAGMA` replaces about 28 failing `ALTER` statements, and the one-time data fixes run once instead of on every boot. The server listens immediately; API calls wait for the database.
- Errors in async routes no longer crash the server (central error handler).
- gzip compression, `no-store` on API data, CORS preflight cached for a day, keep-alive tuned for Render's proxy.
- Login/register rate limited (20 per 15 min per IP), email format checks, constant-time login check, `JWT_SECRET` required in production.
- Route ids validated, SQL built once at start-up, `/health` endpoint.

## Keep Render awake (free plan)
Add a free UptimeRobot monitor for `https://<your-api>.onrender.com/health` every 5 minutes.
