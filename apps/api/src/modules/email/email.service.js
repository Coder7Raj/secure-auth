import { env } from "../../config/env.js";
import { resend } from "./email.client.js";
import {
  createEmailVerificationTemplate,
  createPasswordResetTemplate,
} from "./email.templates.js";

export async function sendVerificationEmail({
  to,
  firstName,
  verificationUrl,
}) {
  const { html, text } = createEmailVerificationTemplate({
    firstName,
    verificationUrl,
  });

  const { data, error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: "Verify your SecureAuth email address",
    html,
    text,
  });

  if (error) {
    throw new Error("Failed to send verification email.");
  }

  return {
    messageId: data?.id ?? null,
  };
}

export async function sendPasswordResetEmail({ to, firstName, resetUrl }) {
  const { html, text } = createPasswordResetTemplate({
    firstName,
    resetUrl,
  });

  const { data, error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: "Reset your SecureAuth password",
    html,
    text,
  });

  if (error) {
    throw new Error("Failed to send password reset email.");
  }

  return {
    messageId: data?.id ?? null,
  };
}
