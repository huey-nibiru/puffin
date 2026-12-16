-- A new agent email is a membership with role agent and a status that can sign in.
-- app.user_id is set by the app from the signed-in session, the same way as app.workspace_id.
CREATE OR REPLACE FUNCTION enforce_admin_agent_grant()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
	actor uuid;
	granting boolean;
BEGIN
	granting := NEW.role = 'agent'
		AND NEW.status IN ('invited', 'active')
		AND (
			TG_OP = 'INSERT'
			OR OLD.role IS DISTINCT FROM 'agent'
			OR OLD.status NOT IN ('invited', 'active')
		);
	IF NOT granting THEN
		RETURN NEW;
	END IF;

	BEGIN
		actor := NULLIF(current_setting('app.user_id', true), '')::uuid;
	EXCEPTION
		WHEN invalid_text_representation THEN
			actor := NULL;
	END;

	IF actor IS NULL OR NOT EXISTS (
		SELECT 1
		FROM memberships
		WHERE workspace_id = NEW.workspace_id
			AND user_id = actor
			AND role = 'admin'
			AND status = 'active'
	) THEN
		RAISE EXCEPTION 'Only an administrator can add an agent email'
			USING ERRCODE = '42501';
	END IF;

	RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS memberships_admin_agent_grant ON memberships;
--> statement-breakpoint
CREATE TRIGGER memberships_admin_agent_grant
	BEFORE INSERT OR UPDATE ON memberships
	FOR EACH ROW
	EXECUTE FUNCTION enforce_admin_agent_grant();
