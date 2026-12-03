export const notFound = (req, res) => res.status(404).json({ error: "Not found" });

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Request is too large" });
  console.error(`${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: "Something went wrong on the server" });
};
