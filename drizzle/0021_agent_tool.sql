ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "agent_config" jsonb DEFAULT '{"enabled":true,"wismo":true,"generalInquiry":true,"damagedItem":true,"refundCapCents":null}'::jsonb NOT NULL;
