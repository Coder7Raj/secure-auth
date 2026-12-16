import { z } from "zod";

const MAX_AUDIT_LOG_OFFSET = 10_000;

export const listAuditLogsSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),

    actorUserId: z.string().uuid().optional(),

    targetUserId: z.string().uuid().optional(),

    action: z.string().trim().min(1).max(100).optional(),

    resource: z.string().trim().min(1).max(100).optional(),

    startDate: z.coerce.date().optional(),

    endDate: z.coerce.date().optional(),

    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict()
  .refine((data) => (data.page - 1) * data.limit <= MAX_AUDIT_LOG_OFFSET, {
    message: "Requested audit log page exceeds the maximum offset.",
    path: ["page"],
  })
  .refine(
    (data) =>
      !data.startDate || !data.endDate || data.startDate <= data.endDate,
    {
      message: "Start date must not be after end date.",
      path: ["startDate"],
    },
  );
