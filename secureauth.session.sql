SELECT
  COUNT(*) AS total_login_audits,
  COUNT(u.id) AS matching_existing_users,
  COUNT(*) - COUNT(u.id) AS resource_ids_without_users
FROM public.audit_logs a
LEFT JOIN public.users u
  ON a."resourceId" = u.id::text
WHERE a.action = 'USER_LOGIN';