-- Disposable test roles and a claim setting, without JWT or PostgREST.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE dining_no_grants NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, dining_no_grants;
GRANT USAGE ON SCHEMA public TO anon, authenticated, dining_no_grants;
