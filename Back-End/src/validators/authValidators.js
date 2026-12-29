import { z } from "zod";

const initiateRegistrationSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Please enter a valid email")
    .toLowerCase(),
});

const completeRegistrationSchema = z.object({
  rawToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  authKey: z.string().min(1),
  masterPasswordHint: z.string().max(50).nullable().optional(),
  kdfSalt: z.string().min(1),
  kdfParams: z.object({
    algorithm: z.literal("argon2id"),
    memoryKiB: z.number().int().positive(),
    iterations: z.number().int().positive(),
    parallelism: z.number().int().positive(),
  }),
  encryptedUserKey: z.string().min(1),
  cryptoVersion: z.int().positive(),
});

export { initiateRegistrationSchema, completeRegistrationSchema };
