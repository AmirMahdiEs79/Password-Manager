import { prisma } from "../config/db.js";
import { randomBytes, createHash } from "node:crypto";
import sendMail from "../services/emailService.js";

const initiateRegistration = async (req, res) => {
  try {
    const { email } = req.body;

    // Check if user already exists
    const userExists = await prisma.user.findUnique({
      where: { email: email },
    });

    if (userExists) {
      return res.status(400);
    } else {
      // Generate a random token and hash it
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");

      // Create a new user //

      // Begin transaction
      await prisma.$transaction(async (tx) => {
        // Remove previous token if exists
        await tx.emailVerification.deleteMany({
          where: {
            email: email,
            purpose: "register",
            consumedAt: null,
          },
        });

        await tx.emailVerification.create({
          data: {
            email: email,
            tokenHash: tokenHash,
            purpose: "register",
            expiresAt: new Date(Date.now() + 900000),
          },
        });
      });

      // Send verification email after transaction commit
      await sendMail({
        from: process.env.MAILTRAP_FROM_EMAIL,
        to: email,
        subject: "Verify your email",
        text: `Please click the link to verify your email: ${process.env.FRONTEND_URL}/verify-email?token=${rawToken}`,
      });

      return res.status(201).json({
        message: "Verify Email Sent Successfully!",
      });
    }
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Something went wrong. Please try again later.",
    });
  }
};

const completeRegistration = async (req, res) => {
  try {
    const { rawToken } = req.body;
    //Hash raw token from frontend
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");

    //Find token hashe in database
    const foundToken = await prisma.emailVerification.findUnique({
      where: { tokenHash: tokenHash },
    });

    const now = new Date();
    
    //Check token expire and consume and purpose
    if (!foundToken) {
      return res.status(404).json({ message: "Invalid or expired token" });
    }
    if (foundToken.purpose !== "register") {
      return res.status(400).json({ message: "Token is invalid" });
    }
    if (foundToken.expiresAt < now) {
      return res.status(400).json({ message: "Token is invalid" });
    }
    if (foundToken.consumedAt !== null) {
      return res.status(400).json({ message: "Token is invalid" });
    }

    //Consume token
    await prisma.$transaction(async (tx) => {
      const tokenUpdateResult = await tx.emailVerification.updateMany({
        where: {
          tokenHash: tokenHash,
          purpose: "register",
          expiresAt: {
            gt: now,
          },
          consumedAt: null,
        },
        data: {
          consumedAt: now,
        },
      });
      if (tokenUpdateResult.count === 1) {
        // Token successfully consumed
      } else {
        throw new Error("INVALID_TOKEN");
      }
      return tokenUpdateResult;
    });
  } catch (error) {
    console.error("Registration error:", error);

    if (error.message === "INVALID_TOKEN") {
      return res.status(400).json({
        message: "Invalid, expired, or already consumed token.",
      });
    }

    return res.status(500).json({
      message: "Something went wrong. Please try again later.",
    });
  }
};

export { initiateRegistration, completeRegistration };
