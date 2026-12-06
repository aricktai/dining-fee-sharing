-- Disposable test roles and a claim setting, without JWT or PostgREST.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE dining_no_grants NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE
AS $$ SELECT jsonb_build_object('role',auth.role(),
  'is_anonymous',CASE current_setting('request.jwt.claim.is_anonymous',true)
    WHEN 'true' THEN true WHEN 'false' THEN false END) $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, dining_no_grants;
GRANT USAGE ON SCHEMA public TO anon, authenticated, dining_no_grants;
