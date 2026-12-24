-- An earlier migration dropped and re-created the embedding column, so a row
-- can be "ready" without an embedding: search never finds it. Mark it failed,
-- so that it can be processed again and does not win over a searchable copy.
UPDATE "bookmarks" SET "status" = 'failed', "failure_reason" = 'Embedding missing'
WHERE "status" = 'ready' AND "embedding" IS NULL;--> statement-breakpoint
-- Nothing prevented a workspace from holding the same link more than once.
-- Keep one row per link (a "ready" one when there is one, otherwise the
-- newest) so that the unique index below can be created.
DELETE FROM "bookmarks" AS "b"
USING (
	SELECT "id", row_number() OVER (
		PARTITION BY "workspace_id", "url_hash_id"
		ORDER BY ("status" = 'ready') DESC, "created_at" DESC, "id" DESC
	) AS "position"
	FROM "bookmarks"
) AS "ranked"
WHERE "b"."id" = "ranked"."id" AND "ranked"."position" > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_url_hash_bookmark_idx" ON "bookmarks" USING btree ("workspace_id","url_hash_id");--> statement-breakpoint
CREATE INDEX "member_identity_idx" ON "member_platform_identities" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "workspace_membership_idx" ON "memberships" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_integration_idx" ON "workspace_integrations" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_invite_idx" ON "workspace_invites" USING btree ("workspace_id");
