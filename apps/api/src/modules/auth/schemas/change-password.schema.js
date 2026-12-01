import { z } from "zod";

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required.")
      .max(128, "Current password must not exceed 128 characters."),

    newPassword: z
      .string()
      .min(12, "New password must be at least 12 characters long.")
      .max(128, "New password must not exceed 128 characters."),
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "New password must be different from the current password.",
    path: ["newPassword"],
  });
