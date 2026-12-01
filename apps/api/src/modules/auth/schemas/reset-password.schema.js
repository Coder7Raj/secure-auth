import { z } from "zod";

export const resetPasswordSchema = z
  .object({
    token: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/, "Invalid or expired password reset token."),
    password: z
      .string()
      .min(12, "Password must be at least 12 characters long.")
      .max(128, "Password must not exceed 128 characters."),
  })
  .strict();
