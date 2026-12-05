import { z } from "zod";

const USER_STATUSES = [
  "PENDING_VERIFICATION",
  "ACTIVE",
  "SUSPENDED",
  "DISABLED",
];

export const listUsersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.enum(USER_STATUSES).optional(),

  search: z.string().trim().min(1).max(254).optional(),

  sortBy: z
    .enum(["createdAt", "updatedAt", "email", "lastLoginAt"])
    .default("createdAt"),

  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
