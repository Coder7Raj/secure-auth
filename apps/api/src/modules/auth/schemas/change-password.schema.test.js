import { describe, expect, it } from "vitest";

import { changePasswordSchema } from "./change-password.schema.js";

describe("changePasswordSchema", () => {
  const validInput = {
    currentPassword: "CurrentPassword123!",
    newPassword: "NewPassword456!",
  };

  it("accepts valid password-change input", () => {
    const result = changePasswordSchema.safeParse(validInput);

    expect(result.success).toBe(true);
  });

  it("rejects a missing current password", () => {
    const result = changePasswordSchema.safeParse({
      newPassword: validInput.newPassword,
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["currentPassword"],
          message: "Invalid input: expected string, received undefined",
        }),
      ]),
    );
  });

  it("rejects an empty current password", () => {
    const result = changePasswordSchema.safeParse({
      ...validInput,
      currentPassword: "",
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["currentPassword"],
          message: "Current password is required.",
        }),
      ]),
    );
  });

  it("rejects a current password longer than 128 characters", () => {
    const result = changePasswordSchema.safeParse({
      ...validInput,
      currentPassword: "a".repeat(129),
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["currentPassword"],
          message: "Current password must not exceed 128 characters.",
        }),
      ]),
    );
  });

  it("rejects a new password shorter than 12 characters", () => {
    const result = changePasswordSchema.safeParse({
      ...validInput,
      newPassword: "Short123!",
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["newPassword"],
          message: "New password must be at least 12 characters long.",
        }),
      ]),
    );
  });

  it("rejects a new password longer than 128 characters", () => {
    const result = changePasswordSchema.safeParse({
      ...validInput,
      newPassword: "a".repeat(129),
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["newPassword"],
          message: "New password must not exceed 128 characters.",
        }),
      ]),
    );
  });

  it("rejects when the new password equals the current password", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "SamePassword123!",
      newPassword: "SamePassword123!",
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["newPassword"],
          message: "New password must be different from the current password.",
        }),
      ]),
    );
  });

  it("rejects unexpected properties", () => {
    const result = changePasswordSchema.safeParse({
      ...validInput,
      userId: "11111111-1111-4111-8111-111111111111",
    });

    expect(result.success).toBe(false);
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "unrecognized_keys",
        }),
      ]),
    );
  });

  it("accepts passwords at the maximum permitted length", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "c".repeat(128),
      newPassword: "n".repeat(128),
    });

    expect(result.success).toBe(true);
  });
});
