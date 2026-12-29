import express from "express";
import {
  initiateRegistration,
  completeRegistration,
} from "../controllers/authController.js";
import registerLimit from "../middleware/registerLimiter.js";

const router = express.Router();

router.post("/register", registerLimit, initiateRegistration);

router.post("/complete-registration", completeRegistration);

export default router;
