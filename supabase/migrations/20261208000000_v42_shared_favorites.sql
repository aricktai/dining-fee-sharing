BEGIN;

CREATE FUNCTION public.dining_favorite_name(p_name text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE v_name text;
BEGIN
  IF p_name IS NULL OR char_length(p_name) > 256 THEN
    RAISE EXCEPTION 'DINING_FAVORITE_INVALID_NAME' USING ERRCODE = '22023';
  END IF;
  v_name := btrim(regexp_replace(p_name, '[[:space:]]+', ' ', 'g'));
  IF char_length(v_name) NOT BETWEEN 1 AND 80 OR v_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'DINING_FAVORITE_INVALID_NAME' USING ERRCODE = '22023';
  END IF;
  RETURN v_name;
END $$;

CREATE TABLE public.dining_shared_favorites (
  name text PRIMARY KEY,
  CONSTRAINT dining_favorite_name_canonical CHECK (name = public.dining_favorite_name(name))
);
CREATE UNIQUE INDEX dining_shared_favorites_name_ci ON public.dining_shared_favorites (lower(name));
ALTER TABLE public.dining_shared_favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dining_shared_favorites FROM PUBLIC, anon, authenticated;
GRANT SELECT (name) ON public.dining_shared_favorites TO anon, authenticated;
CREATE POLICY dining_shared_favorites_read ON public.dining_shared_favorites FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.dining_favorite_add_budget (
  singleton boolean PRIMARY KEY CHECK (singleton),
  window_start timestamptz NOT NULL,
  used integer NOT NULL CHECK (used BETWEEN 0 AND 10)
);
INSERT INTO public.dining_favorite_add_budget VALUES (true, clock_timestamp(), 0);
ALTER TABLE public.dining_favorite_add_budget ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dining_favorite_add_budget FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.dining_add_favorite(p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
DECLARE
  v_name text := public.dining_favorite_name(p_name);
  v_existing text;
  v_start timestamptz;
  v_used integer;
  v_now timestamptz;
BEGIN
  SELECT name INTO v_existing FROM public.dining_shared_favorites WHERE lower(name) = lower(v_name);
  IF FOUND THEN RETURN v_existing; END IF;
  SELECT window_start, used INTO STRICT v_start, v_used
    FROM public.dining_favorite_add_budget WHERE singleton FOR UPDATE;
  SELECT name INTO v_existing FROM public.dining_shared_favorites WHERE lower(name) = lower(v_name);
  IF FOUND THEN RETURN v_existing; END IF;
  v_now := clock_timestamp();
  IF v_now >= v_start + interval '1 minute' THEN
    v_start := v_now;
    v_used := 0;
  END IF;
  IF v_used >= 10 THEN
    RAISE EXCEPTION 'DINING_FAVORITE_RATE_LIMIT';
  END IF;
  IF (SELECT count(*) FROM public.dining_shared_favorites) >= 250 THEN
    RAISE EXCEPTION 'DINING_FAVORITE_LIST_FULL';
  END IF;
  INSERT INTO public.dining_shared_favorites VALUES (v_name) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT name INTO v_existing FROM public.dining_shared_favorites WHERE lower(name) = lower(v_name);
    IF NOT FOUND THEN RAISE EXCEPTION 'DINING_FAVORITE_NOT_FOUND'; END IF;
    RETURN v_existing;
  END IF;
  UPDATE public.dining_favorite_add_budget SET window_start = v_start, used = v_used + 1 WHERE singleton;
  RETURN v_name;
END $$;

CREATE FUNCTION public.dining_rename_favorite(p_current text, p_name text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
DECLARE v_name text;
BEGIN
  IF public.dining_is_shared_member() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'DINING_FAVORITE_MEMBER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  v_name := public.dining_favorite_name(p_name);
  UPDATE public.dining_shared_favorites SET name = v_name WHERE name = p_current;
  IF NOT FOUND THEN RAISE EXCEPTION 'DINING_FAVORITE_NOT_FOUND'; END IF;
  RETURN v_name;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'DINING_FAVORITE_DUPLICATE' USING ERRCODE = '23505';
END $$;

CREATE FUNCTION public.dining_delete_favorite(p_current text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog SET lock_timeout = '2s' AS $$
BEGIN
  IF public.dining_is_shared_member() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'DINING_FAVORITE_MEMBER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.dining_shared_favorites WHERE name = p_current;
  IF NOT FOUND THEN RAISE EXCEPTION 'DINING_FAVORITE_NOT_FOUND'; END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.dining_favorite_name(text), public.dining_add_favorite(text),
  public.dining_rename_favorite(text, text), public.dining_delete_favorite(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dining_add_favorite(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dining_rename_favorite(text, text), public.dining_delete_favorite(text) TO authenticated;

COMMIT;
