import argon2 from "argon2";
import { AppError } from "../../../common/errors/app-error.js";
import { env } from "../../../config/env.js";
import { prisma } from "../../../lib/prisma.js";
import { sendVerificationEmail } from "../../../modules/email/email.service.js";
import { recordAuditEvent } from "../../audit/audit-log.service.js";
import { createEmailVerificationToken } from "./email-verification.service.js";

export async function registerUser(
  input,
  { ipAddress = null, userAgent = null } = {},
) {
  const { email, password, firstName, lastName } = input;

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  let user;
  let verificationToken;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          passwordHash,
          firstName,
          lastName,
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          status: true,
          emailVerifiedAt: true,
          createdAt: true,
        },
      });

      const token = await createEmailVerificationToken(createdUser.id, tx);

      await recordAuditEvent(
        {
          actorUserId: null,
          targetUserId: createdUser.id,
          action: "USER_REGISTERED",
          resource: "USER",
          resourceId: createdUser.id,
          ipAddress,
          userAgent,
          metadata: {
            method: "SELF_SERVICE",
          },
        },
        { db: tx },
      );

      return {
        user: createdUser,
        verificationToken: token.token,
      };
    });

    user = result.user;
    verificationToken = result.verificationToken;
  } catch (error) {
    if (error?.code === "P2002") {
      const target = error.meta?.target;

      const emailConflict =
        target === "email" ||
        (Array.isArray(target) && target.includes("email"));

      if (emailConflict) {
        throw new AppError("An account with this email already exists", 409);
      }
    }

    throw error;
  }

  const verificationUrl = new URL("/verify-email", env.CLIENT_URL);

  verificationUrl.searchParams.set("token", verificationToken);

  await sendVerificationEmail({
    to: user.email,
    firstName: user.firstName,
    verificationUrl: verificationUrl.toString(),
  });

  return user;
}
