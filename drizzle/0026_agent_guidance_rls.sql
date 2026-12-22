ALTER TABLE "agent_guidance" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "agent_guidance" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "agent_guidance_workspace_isolation" ON "agent_guidance" USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid) WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
