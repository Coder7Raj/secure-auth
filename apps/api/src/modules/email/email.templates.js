function escapeHtml(value = "") {
  const entities = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  return String(value).replace(/[&<>"']/g, (character) => {
    return entities[character];
  });
}

function sanitizeText(value = "") {
  return String(value)
    .replace(/[\r\n\t]/g, " ")
    .trim();
}

function validateActionUrl(url) {
  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("Invalid action URL.");
  }

  const isLocalhost =
    parsedUrl.hostname === "localhost" ||
    parsedUrl.hostname === "127.0.0.1" ||
    parsedUrl.hostname === "[::1]";

  const isSecure = parsedUrl.protocol === "https:";
  const isLocalDevelopment =
    process.env.NODE_ENV !== "production" &&
    isLocalhost &&
    parsedUrl.protocol === "http:";

  if (!isSecure && !isLocalDevelopment) {
    throw new Error("Invalid action URL.");
  }

  return parsedUrl.toString();
}

function validateVerificationUrl(verificationUrl) {
  return validateActionUrl(verificationUrl);
}

export function createEmailVerificationTemplate({
  firstName,
  verificationUrl,
}) {
  const safeFirstName = sanitizeText(firstName || "there");

  const safeUrl = validateVerificationUrl(verificationUrl);

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Verify your email</title>
      </head>
      <body>
        <main>
          <h1>Verify your email address</h1>
          <p>Hello ${escapeHtml(safeFirstName)},</p>
          <p>
            Thank you for registering with SecureAuth.
            Please verify your email address using the link below.
          </p>
          <p>
            <a href="${escapeHtml(safeUrl)}">
              Verify email address
            </a>
          </p>
          <p>
            If you did not create this account, you can safely ignore this email.
          </p>
        </main>
      </body>
    </html>
  `;

  const text = [
    "Verify your email address",
    "",
    `Hello ${safeFirstName},`,
    "",
    "Thank you for registering with SecureAuth.",
    "Use the following link to verify your email address:",
    safeUrl,
    "",
    "If you did not create this account, you can safely ignore this email.",
  ].join("\n");

  return { html, text };
}

export function createPasswordResetTemplate({ firstName, resetUrl }) {
  const safeFirstName = sanitizeText(firstName || "there");
  const safeUrl = validateActionUrl(resetUrl);

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Reset your password</title>
      </head>
      <body>
        <main>
          <h1>Reset your password</h1>
          <p>Hello ${escapeHtml(safeFirstName)},</p>
          <p>
            We received a request to reset your SecureAuth password.
            Use the link below to choose a new password.
          </p>
          <p>
            <a href="${escapeHtml(safeUrl)}">
              Reset password
            </a>
          </p>
          <p>
            This link expires in 15 minutes and can only be used once.
          </p>
          <p>
            If you did not request a password reset,
            you can safely ignore this email.
          </p>
        </main>
      </body>
    </html>
  `;

  const text = [
    "Reset your password",
    "",
    `Hello ${safeFirstName},`,
    "",
    "We received a request to reset your SecureAuth password.",
    "Use the following link to choose a new password:",
    safeUrl,
    "",
    "This link expires in 15 minutes and can only be used once.",
    "",
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n");

  return { html, text };
}
