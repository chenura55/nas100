// Express 4 does not catch errors thrown inside async handlers. This forwards them to the error middleware
// so one bad request can never crash the server.
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
