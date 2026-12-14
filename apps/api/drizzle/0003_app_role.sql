-- F-07: audit_events is append-only also against TRUNCATE, and the api runs as a non-owner role.
CREATE TRIGGER audit_events_no_truncate
  BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION audit_events_append_only();
--> statement-breakpoint
-- bixy_app: the role the api connects as. No ownership, no TRUNCATE, and only SELECT + INSERT on audit_events.
-- Created NOLOGIN here; migrate.ts gives it LOGIN and a password from APP_DB_PASSWORD (when set).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bixy_app') THEN
    CREATE ROLE bixy_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO bixy_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO bixy_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON audit_events FROM bixy_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO bixy_app;
--> statement-breakpoint
-- Tables and sequences created by later migrations (run by the owner) get the same grants.
-- A later append-only table must REVOKE UPDATE, DELETE from bixy_app itself.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bixy_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO bixy_app;
