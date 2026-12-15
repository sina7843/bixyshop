-- BIXY-03 review: a publication (the reprice job record) may only fill in its status, counts and finish time,
-- and only while it is running; a finished one is history like sku_prices. Rows are never deleted.
CREATE TRIGGER price_publications_immutable BEFORE UPDATE OR DELETE ON "price_publications"
  FOR EACH ROW EXECUTE FUNCTION bixy_guard_immutable('status', 'changed_count', 'unchanged_count', 'blocked_count', 'finished_at');--> statement-breakpoint
CREATE TRIGGER price_publications_finished BEFORE UPDATE ON "price_publications"
  FOR EACH ROW WHEN (OLD.status <> 'running') EXECUTE FUNCTION bixy_guard_immutable();
