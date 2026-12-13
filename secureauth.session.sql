SELECT
  DATE("createdAt") AS audit_date,
  COUNT(*) AS total
FROM audit_logs
WHERE "userAgent" = 'SecureAuth Integration Test'
GROUP BY DATE("createdAt")
ORDER BY audit_date;