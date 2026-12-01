import { describe, expect, it } from "vitest";

import { resetPasswordSchema } from "./reset-password.schema.js";

describe("resetPasswordSchema", () => {
  const validInput = {
    token: "a".repeat(43),
    password: "NewStrongPassword123",
  };

  it("accepts valid reset-password input", () => {
    const result = resetPasswordSchema.safeParse(validInput);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(validInput);
  });

  it("rejects a token with an invalid format", () => {
    const result = resetPasswordSchema.safeParse({
      ...validInput,
      token: "invalid-token",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a password shorter than 12 characters", () => {
    const result = resetPasswordSchema.safeParse({
      ...validInput,
      password: "short",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a password longer than 128 characters", () => {
    const result = resetPasswordSchema.safeParse({
      ...validInput,
      password: "a".repeat(129),
    });

    expect(result.success).toBe(false);
  });

  it("rejects unexpected properties", () => {
    const result = resetPasswordSchema.safeParse({
      ...validInput,
      ipAddress: "127.0.0.1",
    });

    expect(result.success).toBe(false);
  });

  it("rejects missing token or password", () => {
    expect(
      resetPasswordSchema.safeParse({
        password: validInput.password,
      }).success,
    ).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        token: validInput.token,
      }).success,
    ).toBe(false);
  });
});
