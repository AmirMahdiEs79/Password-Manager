import { error } from "node:console";
import { prisma } from "../config/db.js";
import { randomBytes, createHash } from "node:crypto";

const register = async (req, res) => {
  const { email } = req.body;

  //Check if user already exists
  const userExists = await prisma.user.findUnique({
    where: { email: email },
  });

  if (userExists) {
    return res.status(400);
  } else {
    //Generate a random token and hash it
    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");

    //Create a new user//

    //Begin transaction
    await prisma.$transaction(async (tx) => {
      //Remove previous token if exist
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
          expiresAt: new Date(Date.now() + 900000), // Set expiration time to 15min from now
        },
      });
    });
    return res.status(201).json({ message: "Verify Email Sent Successfully!" });
  }
};

export default register;
