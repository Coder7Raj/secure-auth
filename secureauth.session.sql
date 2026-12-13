SELECT
  COUNT(*) AS total_login_test_audit_logs
FROM audit_logs
WHERE "userAgent" LIKE 'SecureAuth Login Integration Test %';