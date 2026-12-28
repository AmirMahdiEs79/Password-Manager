import { prisma } from "../config/db.js";
import { randomBytes, createHash } from "node:crypto";
import sendMail from "../services/emailService.js";

const register = async (req, res) => {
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

export default register;
