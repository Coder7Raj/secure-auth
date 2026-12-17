import { describe, expect, it } from "vitest";
import { updateProfileSchema } from "./update-profile.schema.js";

describe("updateProfileSchema", () => {
  it("accepts a first-name update", () => {
    expect(
      updateProfileSchema.parse({
        firstName: " Raj ",
      }),
    ).toEqual({
      firstName: "Raj",
    });
  });

  it("accepts a last-name update", () => {
    expect(
      updateProfileSchema.parse({
        lastName: "Rahman",
      }),
    ).toEqual({
      lastName: "Rahman",
    });
  });

  it("accepts updating both fields", () => {
    expect(
      updateProfileSchema.parse({
        firstName: "Raj",
        lastName: "Rahman",
      }),
    ).toEqual({
      firstName: "Raj",
      lastName: "Rahman",
    });
  });

  it("rejects an empty object", () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it("rejects an empty first name", () => {
    expect(
      updateProfileSchema.safeParse({
        firstName: "   ",
      }).success,
    ).toBe(false);
  });

  it("rejects names longer than 80 characters", () => {
    expect(
      updateProfileSchema.safeParse({
        firstName: "a".repeat(81),
      }).success,
    ).toBe(false);
  });

  it("rejects null values", () => {
    expect(
      updateProfileSchema.safeParse({
        firstName: null,
      }).success,
    ).toBe(false);
  });

  it("rejects unknown properties", () => {
    expect(
      updateProfileSchema.safeParse({
        firstName: "Raj",
        email: "attacker@example.test",
      }).success,
    ).toBe(false);
  });

  it("rejects attempts to supply a user ID", () => {
    expect(
      updateProfileSchema.safeParse({
        firstName: "Raj",
        userId: "00000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(false);
  });
});
