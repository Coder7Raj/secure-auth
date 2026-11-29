import { env } from "../../../config/env.js";
import { prisma } from "../../../lib/prisma.js";
import { sendVerificationEmail } from "../../../modules/email/email.service.js";
import { createEmailVerificationToken } from "./email-verification.service.js";

/**
 * Resend an email verification message when the account
 * exists and is still pending verification.
 *
 * The caller always receives the same successful outcome,
 * regardless of whether an eligible account exists.
 */
export async function resendVerificationEmail(email) {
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

    if (!existingUser || existingUser.status !== "PENDING_VERIFICATION") {
      return null;
    }

    const { token } = await createEmailVerificationToken(existingUser.id, tx);

    return {
      email: existingUser.email,
      firstName: existingUser.firstName,
      token,
    };
  });

  // Do not send email for nonexistent or already-verified accounts.
  if (!user) {
    return;
  }

  const verificationUrl = new URL("/verify-email", env.CLIENT_URL);
  verificationUrl.searchParams.set("token", user.token);

  await sendVerificationEmail({
    to: user.email,
    firstName: user.firstName,
    verificationUrl: verificationUrl.toString(),
  });
}
