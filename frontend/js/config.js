// The only file you edit when the backend URL changes.
const API = location.hostname === "localhost" || location.protocol === "file:"
  ? "http://localhost:3000"
  : "https://nas100.onrender.com";

// Render's free tier sleeps. Ping it right away so it is awake by the time the user logs in.
fetch(API + "/health", { mode: "no-cors", keepalive: true }).catch(() => {});
