const SENSITIVE_KEY_PATTERN =
  /password|passphrase|access.?token|refresh.?token|token.?hash|(^|[_-])token($|[_-])|secret|authorization|cookie|credential|api.?key/i;

const REDACTED_VALUE = "[REDACTED]";

/**
 * Recursively redact sensitive values from audit metadata.
 */
export function sanitizeAuditMetadata(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeAuditMetadata);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        key,
        SENSITIVE_KEY_PATTERN.test(key)
          ? REDACTED_VALUE
          : sanitizeAuditMetadata(nestedValue),
      ]),
    );
  }

  return value;
}
