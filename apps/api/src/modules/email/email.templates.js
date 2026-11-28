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

export function createEmailVerificationTemplate({
  firstName,
  verificationUrl,
}) {
  const safeFirstName = sanitizeText(firstName || "there");

  const parsedUrl = new URL(verificationUrl);

  if (parsedUrl.protocol !== "https:") {
    throw new Error("Invalid verification URL.");
  }

  const safeUrl = parsedUrl.toString();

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
