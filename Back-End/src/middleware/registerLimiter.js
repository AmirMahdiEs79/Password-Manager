import { rateLimit } from "express-rate-limit";

const registerLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});

export default registerLimit;