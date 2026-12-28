import express from "express";
import {
  register,
  completeRegistration,
} from "../controllers/authController.js";
import registerLimit from "../middleware/registerLimiter.js";

const router = express.Router();

router.post("/register", registerLimit, register);

router.post("/complete-registration", completeRegistration);

export default router;
