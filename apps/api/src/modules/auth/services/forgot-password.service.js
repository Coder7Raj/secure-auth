import { env } from "../../../config/env.js";
import { prisma } from "../../../lib/prisma.js";
import { sendPasswordResetEmail } from "../../../modules/email/email.service.js";
import { createPasswordResetToken } from "./password-reset-token.service.js";

/**
 * Request a password-reset email.
 *
 * Only active accounts receive reset emails.
 * The caller receives no information about account existence.
 */
export async function forgotPassword(email) {
  const user = await prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        firstName: true,
        status: true,
      },
    });

    if (!existingUser || existingUser.status !== "ACTIVE") {
      return null;
    }

    const { token } = await createPasswordResetToken(existingUser.id, tx);

    return {
      email: existingUser.email,
      firstName: existingUser.firstName,
      token,
    };
  });

  // Never send email for an ineligible account.
  if (!user) {
    return;
  }

  const resetUrl = new URL("/reset-password", env.CLIENT_URL);

  resetUrl.searchParams.set("token", user.token);

  await sendPasswordResetEmail({
    to: user.email,
    firstName: user.firstName,
    resetUrl: resetUrl.toString(),
  });
}
