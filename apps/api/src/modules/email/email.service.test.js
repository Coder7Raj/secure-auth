// import { beforeEach, describe, expect, it, vi } from "vitest";

// const { sendMock } = vi.hoisted(() => ({
//   sendMock: vi.fn(),
// }));

// vi.mock("./email.client.js", () => ({
//   resend: {
//     emails: {
//       send: sendMock,
//     },
//   },
// }));

// import { sendVerificationEmail } from "./email.service.js";

// describe("Email service", () => {
//   beforeEach(() => {
//     vi.clearAllMocks();
//   });

//   it("sends an email verification message", async () => {
//     sendMock.mockResolvedValue({
//       data: { id: "email_test_123" },
//       error: null,
//     });

//     const result = await sendVerificationEmail({
//       to: "user@example.com",
//       firstName: "Raj",
//       verificationUrl: "http://localhost:5173/verify-email?token=test",
//     });

//     expect(result).toEqual({
//       messageId: "email_test_123",
//     });

//     expect(sendMock).toHaveBeenCalledWith(
//       expect.objectContaining({
//         to: "user@example.com",
//         subject: "Verify your SecureAuth email address",
//         html: expect.stringContaining("Raj"),
//         text: expect.stringContaining("verify your email address"),
//       }),
//     );
//   });

//   it("throws a generic error when Resend returns an error", async () => {
//     sendMock.mockResolvedValue({
//       data: null,
//       error: { message: "Provider error with sensitive details" },
//     });

//     await expect(
//       sendVerificationEmail({
//         to: "user@example.com",
//         firstName: "Raj",
//         verificationUrl: "http://localhost:5173/verify-email?token=test",
//       }),
//     ).rejects.toThrow("Failed to send verification email.");
//   });

//   it("does not expose untrusted HTML in the email template", async () => {
//     sendMock.mockResolvedValue({
//       data: { id: "email_test_123" },
//       error: null,
//     });

//     await sendVerificationEmail({
//       to: "user@example.com",
//       firstName: '<img src=x onerror="alert(1)">',
//       verificationUrl: "http://localhost:5173/verify-email?token=test",
//     });

//     const emailPayload = sendMock.mock.calls[0][0];

//     expect(emailPayload.html).not.toContain('<img src=x onerror="alert(1)">');
//     expect(emailPayload.html).toContain("&lt;img");
//   });
// });

// this only for development, in production we will use the Resend email provider
import { beforeEach, describe, expect, it, vi } from "vitest";

const { deliverEmailMock } = vi.hoisted(() => ({
  deliverEmailMock: vi.fn(),
}));

vi.mock("./email.client.js", () => ({
  deliverEmail: deliverEmailMock,
}));

import { sendVerificationEmail } from "./email.service.js";

describe("Email service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends an email verification message", async () => {
    deliverEmailMock.mockResolvedValue({
      messageId: "email_test_123",
    });

    const result = await sendVerificationEmail({
      to: "user@example.com",
      firstName: "Raj",
      verificationUrl: "http://localhost:5173/verify-email?token=test",
    });

    expect(result).toEqual({
      messageId: "email_test_123",
    });

    expect(deliverEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "user@example.com",
        subject: "Verify your SecureAuth email address",
        html: expect.stringContaining("Raj"),
        text: expect.stringContaining("verify your email address"),
      }),
    );
  });

  it("throws a generic error when the email provider fails", async () => {
    deliverEmailMock.mockRejectedValue(
      new Error("Provider error with sensitive details"),
    );

    await expect(
      sendVerificationEmail({
        to: "user@example.com",
        firstName: "Raj",
        verificationUrl: "http://localhost:5173/verify-email?token=test",
      }),
    ).rejects.toThrow("Failed to send verification email.");
  });

  it("does not expose untrusted HTML in the email template", async () => {
    deliverEmailMock.mockResolvedValue({
      messageId: "email_test_123",
    });

    await sendVerificationEmail({
      to: "user@example.com",
      firstName: '<img src=x onerror="alert(1)">',
      verificationUrl: "http://localhost:5173/verify-email?token=test",
    });

    const emailPayload = deliverEmailMock.mock.calls[0][0];

    expect(emailPayload.html).not.toContain('<img src=x onerror="alert(1)">');
    expect(emailPayload.html).toContain("&lt;img");
  });
});
