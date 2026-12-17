import { AppError } from "../../common/errors/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { recordAuditEvent } from "../audit/audit-log.service.js";

const PROFILE_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
};

export async function updateOwnProfile({
  userId,
  firstName,
  lastName,
  ipAddress = null,
  userAgent = null,
}) {
  if (typeof userId !== "string" || userId.length === 0) {
    throw new TypeError("A valid userId is required.");
  }

  const data = {};

  if (firstName !== undefined) {
    data.firstName = firstName;
  }

  if (lastName !== undefined) {
    data.lastName = lastName;
  }

  if (Object.keys(data).length === 0) {
    throw new TypeError("At least one profile field is required.");
  }

  return prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!existingUser) {
      throw new AppError("User not found.", 404);
    }

    const changedFields = Object.keys(data).filter(
      (field) => existingUser[field] !== data[field],
    );

    if (changedFields.length === 0) {
      const unchangedUser = await tx.user.findUnique({
        where: {
          id: userId,
        },
        select: PROFILE_SELECT,
      });

      return unchangedUser;
    }

    const updatedUser = await tx.user.update({
      where: {
        id: userId,
      },
      data,
      select: PROFILE_SELECT,
    });

    await recordAuditEvent(
      {
        actorUserId: userId,
        targetUserId: userId,
        action: "USER_PROFILE_UPDATED",
        resource: "USER",
        resourceId: userId,
        ipAddress,
        userAgent,
        metadata: {
          changedFields: changedFields.sort(),
        },
      },
      { db: tx },
    );

    return updatedUser;
  });
}
