import { rateLimit } from "express-rate-limit";

const limiter = (limit, message) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message },
  });

export const apiLimiter = limiter(Number(process.env.API_RATE_LIMIT_MAX) || 600, "Too many requests. Please try again later.");
export const authLimiter = limiter(Number(process.env.AUTH_RATE_LIMIT_MAX) || 10, "Too many attempts. Please try again in 15 minutes.");
export const aiLimiter = limiter(Number(process.env.AI_RATE_LIMIT_MAX) || 20, "Too many AI searches. Please try again later.");
