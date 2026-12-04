import { z } from "zod";
import { prisma } from "../../lib/prisma.js";

const auditEventSchema = z
  .object({
    actorUserId: z.string().uuid().nullable().optional(),
    targetUserId: z.string().uuid().nullable().optional(),
    action: z.string().trim().min(1).max(100),
    resource: z.string().trim().min(1).max(100).nullable().optional(),
    resourceId: z.string().trim().min(1).max(191).nullable().optional(),
    ipAddress: z.string().nullable().optional(),
    userAgent: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

const SENSITIVE_KEY_PATTERN =
  /password|passphrase|access.?token|refresh.?token|token.?hash|(^|[_-])token($|[_-])|secret|authorization|cookie|credential|api.?key/i;

const REDACTED_VALUE = "[REDACTED]";

/**
 * Recursively redact sensitive values from audit metadata.
 */
function sanitizeMetadata(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeMetadata);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        key,
        SENSITIVE_KEY_PATTERN.test(key)
          ? REDACTED_VALUE
          : sanitizeMetadata(nestedValue),
      ]),
    );
  }

  return value;
}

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
      ipAddress: ipAddress?.slice(0, 45) ?? null,
      userAgent: userAgent?.slice(0, 512) ?? null,
      ...(metadata !== undefined
        ? { metadata: sanitizeMetadata(metadata) }
        : {}),
    },
  });
}
