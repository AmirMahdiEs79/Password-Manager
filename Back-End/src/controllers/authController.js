import { prisma } from "../config/db.js";
import { randomBytes, createHash } from "node:crypto";
import sendMail from "../services/emailService.js";
import * as argon2 from "argon2";

const initiateRegistration = async (req, res) => {
  try {
    const { email } = req.body;

    // Check if user already exists
    const userExists = await prisma.user.findUnique({
      where: { email: email },
    });

    if (userExists) {
      return res.status(400).json({
        message:
          "If an account with this email exists, you will receive further instructions if applicable.",
      });
    } else {
      // Generate a random token and hash it
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");

      // Begin transaction
      const isEmailRegistered = await prisma.$transaction(async (tx) => {
        //Add Advisory Locks Transaction-Level
        await tx.$executeRaw` SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`;

        // Check if user already exists
        const userExists = await tx.user.findUnique({
          where: { email: email },
        });

        if (userExists) {
          return true;
        } else {
          // Remove previous token if exists
          await tx.emailVerification.deleteMany({
            where: {
              email: email,
              purpose: "register",
              consumedAt: null,
            },
          });

          // Create new Emailverfication record
          await tx.emailVerification.create({
            data: {
              email: email,
              tokenHash: tokenHash,
              purpose: "register",
              expiresAt: new Date(Date.now() + 900000),
            },
          });
        }
        return false;
      });

      if (isEmailRegistered) {
        return res.status(400).json({
          message:
            "If an account with this email exists, you will receive further instructions if applicable.",
        });
      }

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
      return res.status(400).json({ message: "Invalid or expired token" });
    }
    if (foundToken.purpose !== "register") {
      return res.status(400).json({ message: "Invalid or expired token" });
    }
    if (foundToken.expiresAt < now) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }
    if (foundToken.consumedAt !== null) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    // Hash authKey from front-end with Argon2id
    const { authKey } = req.body;
    const passwordHash = await argon2.hash(authKey, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
      hashLength: 32,
    });

    //Atomically consume token, create user, and initialize vault
    await prisma.$transaction(async (tx) => {
      //Consume token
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

      // Create user
      const user = await tx.user.create({
        data: {
          email: foundToken.email,
          emailVerifiedAt: now,
          passwordHash: passwordHash,
          masterPasswordHint: req.body.masterPasswordHint,
          kdfSalt: req.body.kdfSalt,
          kdfParams: req.body.kdfParams,
          encryptedUserKey: req.body.encryptedUserKey,
          cryptoVersion: req.body.cryptoVersion,
        },
      });

      // Create Vault
      await tx.vault.create({
        data: {
          userId: user.id,
        },
      });

      // Add audit log
      await tx.AuditLog.create({
        data: {
          userId: user.id,
          eventType: "register",
          metaData: {
            method: "email_verification",
            vaultCreated: true,
          },
        },
      });
    });
    return res
      .status(201)
      .json({ message: "User and vault created successfully!" });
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
