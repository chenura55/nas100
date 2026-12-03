// Basic hardening headers for an API (what helmet would add, without the dependency)
export const securityHeaders = (req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=15552000; includeSubDomains",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
  next();
};

// API responses are per-user data: never let a browser or proxy cache them
export const noStore = (req, res, next) => { res.set("Cache-Control", "no-store"); next(); };
