import { describe, expect, it, vi } from "vitest";

import { withSerializableTransaction } from "./serializable-transaction.js";

describe("withSerializableTransaction", () => {
  it("runs the callback in a Serializable transaction", async () => {
    const result = { success: true };
    const callback = vi.fn().mockResolvedValue(result);
    const db = {
      $transaction: vi.fn(async (fn) => fn({})),
    };

    await expect(withSerializableTransaction(db, callback)).resolves.toBe(
      result,
    );

    expect(db.$transaction).toHaveBeenCalledWith(callback, {
      isolationLevel: "Serializable",
    });
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("retries P2034 conflicts and eventually succeeds", async () => {
    const callback = vi.fn();
    const conflict = Object.assign(new Error("Serialization conflict"), {
      code: "P2034",
    });

    callback.mockResolvedValue("success");

    const db = {
      $transaction: vi
        .fn()
        .mockRejectedValueOnce(conflict)
        .mockRejectedValueOnce(conflict)
        .mockImplementation(async (fn) => fn({})),
    };

    await expect(
      withSerializableTransaction(db, callback, {
        retryDelayMs: 0,
      }),
    ).resolves.toBe("success");

    expect(db.$transaction).toHaveBeenCalledTimes(3);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("stops after the configured retry limit", async () => {
    const conflict = Object.assign(new Error("Serialization conflict"), {
      code: "P2034",
    });

    const db = {
      $transaction: vi.fn().mockRejectedValue(conflict),
    };

    await expect(
      withSerializableTransaction(db, vi.fn(), {
        maxRetries: 2,
        retryDelayMs: 0,
      }),
    ).rejects.toBe(conflict);

    expect(db.$transaction).toHaveBeenCalledTimes(3);
  });

  it("does not retry errors other than P2034", async () => {
    const error = Object.assign(new Error("Database unavailable"), {
      code: "P1001",
    });

    const db = {
      $transaction: vi.fn().mockRejectedValue(error),
    };

    await expect(
      withSerializableTransaction(db, vi.fn(), {
        retryDelayMs: 0,
      }),
    ).rejects.toBe(error);

    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid retry configuration", async () => {
    const db = {
      $transaction: vi.fn(),
    };

    await expect(
      withSerializableTransaction(db, vi.fn(), {
        maxRetries: -1,
      }),
    ).rejects.toThrow("maxRetries must be a non-negative integer");

    await expect(
      withSerializableTransaction(db, vi.fn(), {
        retryDelayMs: -1,
      }),
    ).rejects.toThrow("retryDelayMs must be a non-negative number");

    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
