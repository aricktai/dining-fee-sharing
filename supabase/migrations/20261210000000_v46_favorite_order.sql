BEGIN;
SET LOCAL lock_timeout = '2s';

ALTER TABLE public.dining_shared_favorites ADD COLUMN sort_position bigint;
WITH ordered AS (
  SELECT name, row_number() OVER (ORDER BY name) AS position FROM public.dining_shared_favorites
)
UPDATE public.dining_shared_favorites f SET sort_position = ordered.position
FROM ordered WHERE f.name = ordered.name;
ALTER TABLE public.dining_shared_favorites
  ALTER COLUMN sort_position SET NOT NULL,
  ADD CONSTRAINT dining_favorite_position_positive CHECK (sort_position > 0),
  ADD CONSTRAINT dining_favorite_position_unique UNIQUE (sort_position) DEFERRABLE INITIALLY IMMEDIATE;
ALTER TABLE public.dining_favorite_add_budget ADD COLUMN list_revision bigint NOT NULL DEFAULT 0;

-- Preserve legacy RPC signatures and grants. Serialize all mutations on the same private row.
CREATE OR REPLACE FUNCTION public.dining_add_favorite(p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
DECLARE
  v_name text := public.dining_favorite_name(p_name);
  v_existing text;
  v_start timestamptz;
  v_used integer;
  v_now timestamptz;
BEGIN
  SELECT window_start, used INTO STRICT v_start, v_used
    FROM public.dining_favorite_add_budget WHERE singleton FOR UPDATE;
  SELECT name INTO v_existing FROM public.dining_shared_favorites WHERE lower(name) = lower(v_name);
  IF FOUND THEN RETURN v_existing; END IF;
  v_now := clock_timestamp();
  IF v_now >= v_start + interval '1 minute' THEN
    v_start := v_now;
    v_used := 0;
  END IF;
  IF v_used >= 10 THEN RAISE EXCEPTION 'DINING_FAVORITE_RATE_LIMIT'; END IF;
  IF (SELECT count(*) FROM public.dining_shared_favorites) >= 250 THEN
    RAISE EXCEPTION 'DINING_FAVORITE_LIST_FULL';
  END IF;
  INSERT INTO public.dining_shared_favorites(name, sort_position)
    SELECT v_name, coalesce(max(sort_position), 0) + 1 FROM public.dining_shared_favorites;
  UPDATE public.dining_favorite_add_budget
    SET window_start = v_start, used = v_used + 1, list_revision = list_revision + 1 WHERE singleton;
  RETURN v_name;
END $$;

CREATE OR REPLACE FUNCTION public.dining_rename_favorite(p_current text, p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
DECLARE v_name text;
BEGIN
  IF public.dining_is_shared_member() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'DINING_FAVORITE_MEMBER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  v_name := public.dining_favorite_name(p_name);
  PERFORM 1 FROM public.dining_favorite_add_budget WHERE singleton FOR UPDATE;
  UPDATE public.dining_shared_favorites SET name = v_name WHERE name = p_current;
  IF NOT FOUND THEN RAISE EXCEPTION 'DINING_FAVORITE_NOT_FOUND'; END IF;
  IF v_name <> p_current THEN
    UPDATE public.dining_favorite_add_budget SET list_revision = list_revision + 1 WHERE singleton;
  END IF;
  RETURN v_name;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'DINING_FAVORITE_DUPLICATE' USING ERRCODE = '23505';
END $$;

CREATE OR REPLACE FUNCTION public.dining_delete_favorite(p_current text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
BEGIN
  IF public.dining_is_shared_member() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'DINING_FAVORITE_MEMBER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.dining_favorite_add_budget WHERE singleton FOR UPDATE;
  DELETE FROM public.dining_shared_favorites WHERE name = p_current;
  IF NOT FOUND THEN RAISE EXCEPTION 'DINING_FAVORITE_NOT_FOUND'; END IF;
  UPDATE public.dining_favorite_add_budget SET list_revision = list_revision + 1 WHERE singleton;
  RETURN true;
END $$;

CREATE FUNCTION public.dining_list_favorites()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object(
    'names', coalesce((SELECT jsonb_agg(name ORDER BY sort_position) FROM public.dining_shared_favorites), '[]'::jsonb),
    'revision', list_revision::text
  )
  FROM public.dining_favorite_add_budget WHERE singleton;
$$;

CREATE FUNCTION public.dining_move_favorite(p_current text, p_direction integer, p_expected_revision text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
DECLARE
  v_revision bigint;
  v_current bigint;
  v_other bigint;
BEGIN
  IF public.dining_is_shared_member() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'DINING_FAVORITE_MEMBER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF p_direction IS NULL OR p_direction NOT IN (-1, 1) THEN
    RAISE EXCEPTION 'DINING_FAVORITE_DIRECTION' USING ERRCODE = '22023';
  END IF;
  SELECT list_revision INTO STRICT v_revision
    FROM public.dining_favorite_add_budget WHERE singleton FOR UPDATE;
  IF p_expected_revision IS DISTINCT FROM v_revision::text THEN
    RAISE EXCEPTION 'DINING_FAVORITE_STALE' USING ERRCODE = '40001';
  END IF;
  SELECT sort_position INTO v_current FROM public.dining_shared_favorites WHERE name = p_current;
  IF NOT FOUND THEN RAISE EXCEPTION 'DINING_FAVORITE_NOT_FOUND'; END IF;
  SELECT CASE WHEN p_direction = -1 THEN
    (SELECT max(sort_position) FROM public.dining_shared_favorites WHERE sort_position < v_current)
    ELSE (SELECT min(sort_position) FROM public.dining_shared_favorites WHERE sort_position > v_current)
  END INTO v_other;
  IF v_other IS NULL THEN RAISE EXCEPTION 'DINING_FAVORITE_BOUNDARY' USING ERRCODE = '22023'; END IF;

  UPDATE public.dining_shared_favorites
    SET sort_position = CASE WHEN sort_position = v_current THEN v_other ELSE v_current END
    WHERE sort_position IN (v_current, v_other);
  UPDATE public.dining_favorite_add_budget SET list_revision = list_revision + 1 WHERE singleton;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.dining_list_favorites(), public.dining_move_favorite(text, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dining_list_favorites() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dining_move_favorite(text, integer, text) TO authenticated;

COMMIT;
