import jwt from "jsonwebtoken";
import { config } from "../config.js";

export const signToken = (u) => ({
  token: jwt.sign({ uid: u.id }, config.jwtSecret, { expiresIn: "30d" }),
  user: { id: u.id, name: u.name, email: u.email },
});

export const auth = (req, res, next) => {
  try {
    const h = req.headers.authorization || "";
    req.uid = jwt.verify(h.startsWith("Bearer ") ? h.slice(7) : "", config.jwtSecret, { algorithms: ["HS256"] }).uid;
    next();
  } catch {
    res.status(401).json({ error: "Please log in again" });
  }
};
