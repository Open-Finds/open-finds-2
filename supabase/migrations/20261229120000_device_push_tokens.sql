-- Phone notifications in the Android app (Firebase Cloud Messaging).
-- One row per phone: the token Firebase gives the app after the person allows
-- notifications. The website keeps using push_subscriptions (web push).
--
-- People only see and remove their own phones. A phone moves to whoever signs
-- in on it last, so register_push_token is the only way in: it is SECURITY
-- DEFINER because it must remove the token from a previous account, which the
-- caller's own RLS cannot see. It only ever writes the caller's auth.uid().

CREATE TABLE IF NOT EXISTS public.device_push_tokens (
  token text PRIMARY KEY CHECK (char_length(token) BETWEEN 20 AND 4096),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform text NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_push_tokens_user ON public.device_push_tokens(user_id);

ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_device_tokens" ON public.device_push_tokens;
CREATE POLICY "select_own_device_tokens" ON public.device_push_tokens FOR SELECT
  TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "delete_own_device_tokens" ON public.device_push_tokens;
CREATE POLICY "delete_own_device_tokens" ON public.device_push_tokens FOR DELETE
  TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.device_push_tokens FROM anon;
REVOKE INSERT, UPDATE ON public.device_push_tokens FROM authenticated;
GRANT SELECT, DELETE ON public.device_push_tokens TO authenticated;

CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text DEFAULT 'android')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL OR char_length(p_token) NOT BETWEEN 20 AND 4096 THEN
    RAISE EXCEPTION 'Invalid token' USING ERRCODE = '22023';
  END IF;
  IF p_platform NOT IN ('android', 'ios') THEN
    RAISE EXCEPTION 'Invalid platform' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.device_push_tokens (token, user_id, platform)
  VALUES (p_token, auth.uid(), p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = auth.uid(), platform = EXCLUDED.platform, last_seen_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;
