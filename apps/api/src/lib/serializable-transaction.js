const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 10;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs an interactive Serializable transaction.
 * Retries only Prisma serialization conflicts (P2034).
 */
export async function withSerializableTransaction(
  db,
  callback,
  { maxRetries = MAX_RETRIES, retryDelayMs = RETRY_DELAY_MS } = {},
) {
  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new TypeError("maxRetries must be a non-negative integer");
  }

  if (!Number.isFinite(retryDelayMs) || retryDelayMs < 0) {
    throw new TypeError("retryDelayMs must be a non-negative number");
  }

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.$transaction(callback, {
        isolationLevel: "Serializable",
      });
    } catch (error) {
      const shouldRetry = error?.code === "P2034" && attempt < maxRetries;

      if (!shouldRetry) {
        throw error;
      }

      if (retryDelayMs > 0) {
        await delay(retryDelayMs * 2 ** attempt);
      }
    }
  }
}
