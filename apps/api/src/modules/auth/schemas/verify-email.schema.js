import { z } from "zod";

export const verifyEmailSchema = z
  .object({
    token: z.string().length(43, "Invalid or expired verification token."),
  })
  .strict();
