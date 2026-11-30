import { z } from "zod";

export const forgotPasswordSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Please provide a valid email address.")
      .max(254, "Email must not exceed 254 characters."),
  })
  .strict();
