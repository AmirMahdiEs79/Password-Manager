import express from "express";
import {
  initiateRegistration,
  completeRegistration,
} from "../controllers/authController.js";
import registerLimit from "../middleware/registerLimiter.js";
import { validateRequest } from "../middleware/validateRequest.js";
import {
  completeRegistrationSchema,
  initiateRegistrationSchema,
} from "../validators/authValidators.js";

const router = express.Router();

router.post(
  "/register",
  registerLimit,
  validateRequest(initiateRegistrationSchema),
  initiateRegistration,
);

router.post(
  "/complete-registration",
  validateRequest(completeRegistrationSchema),
  completeRegistration,
);

export default router;
