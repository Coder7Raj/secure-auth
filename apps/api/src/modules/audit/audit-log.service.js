import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { sanitizeAuditMetadata } from "./audit-metadata.js";

const auditEventSchema = z
  .object({
    actorUserId: z.string().uuid().nullable().optional(),
    targetUserId: z.string().uuid().nullable().optional(),
    action: z.string().trim().min(1).max(100),
    resource: z.string().trim().min(1).max(100).nullable().optional(),
    resourceId: z.string().trim().min(1).max(100).nullable().optional(),
    // ipAddress: z.string().nullable().optional(),
    // userAgent: z.string().nullable().optional(),
    ipAddress: z.string().max(45).nullable().optional(),
    userAgent: z.string().max(512).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

/**
 * Persist a security or business audit event.
 *
 * Pass { db: tx } when calling from an existing Prisma transaction.
 */
export async function recordAuditEvent(event, { db = prisma } = {}) {
  const validatedEvent = auditEventSchema.parse(event);

  const {
    actorUserId,
    targetUserId,
    action,
    resource,
    resourceId,
    ipAddress,
    userAgent,
    metadata,
  } = validatedEvent;

  return db.auditLog.create({
    data: {
      actorUserId: actorUserId ?? null,
      targetUserId: targetUserId ?? null,
      action,
      resource: resource ?? null,
      resourceId: resourceId ?? null,
      // ipAddress: ipAddress?.slice(0, 45) ?? null,
      // userAgent: userAgent?.slice(0, 512) ?? null,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
      ...(metadata !== undefined
        ? { metadata: sanitizeAuditMetadata(metadata) }
        : {}),
    },
  });
}
