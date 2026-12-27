import express from "express";
import register from "../controllers/authController.js";
import registerLimit from "../middleware/registerLimiter.js";

const router = express.Router();

router.post("/register", registerLimit, register);

export default router;
