// import { Resend } from "resend";
// import { env } from "../../config/env.js";

// export const resend = new Resend(env.RESEND_API_KEY);

// this only for development, in production we will use the Resend email provider
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { env } from "../../config/env.js";

const resend =
  env.EMAIL_PROVIDER === "resend" ? new Resend(env.RESEND_API_KEY) : null;

const mailpitTransport =
  env.EMAIL_PROVIDER === "mailpit"
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: false,
      })
    : null;

export async function deliverEmail(payload) {
  if (env.EMAIL_PROVIDER === "mailpit") {
    const result = await mailpitTransport.sendMail(payload);

    return {
      messageId: result.messageId ?? null,
    };
  }

  const { data, error } = await resend.emails.send(payload);

  if (error) {
    throw new Error("Email provider rejected the message.");
  }

  return {
    messageId: data?.id ?? null,
  };
}
