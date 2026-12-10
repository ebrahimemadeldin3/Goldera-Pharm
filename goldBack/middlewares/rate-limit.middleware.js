import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const normalizeEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase().slice(0, 254) : "";

/**
 * Brute-force protection for login: at most `limit` FAILED attempts per
 * `windowMs` for each IP + email pair. Successful logins are not counted, so
 * normal use is never affected. Returns 429 with a clear message.
 */
export function createLoginLimiter({
  limit = 10,
  windowMs = 15 * 60 * 1000,
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) =>
      `${ipKeyGenerator(req.ip ?? "")}|${normalizeEmail(req.body?.email)}`,
    handler: (req, res) => {
      const retryAfter = Math.ceil(windowMs / 60000);
      res.status(429).json({
        status: "fail",
        statusCode: 429,
        code: "TOO_MANY_ATTEMPTS",
        message: `Too many failed login attempts. Please wait up to ${retryAfter} minutes and try again.`,
      });
    },
  });
}

export const loginLimiter = createLoginLimiter();
