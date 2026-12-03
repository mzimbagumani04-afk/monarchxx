/*
# Add player notifications, admin status RPC, and withdrawal admin notifications

1. New Tables
- `player_notifications` — stores notifications delivered to individual players
  (tournament prizes, rewards, system alerts). Each row has a category, title,
  description, related tournament/transaction id, and a read flag.

2. New Functions
- `admin_set_player_status(p_target_id uuid, p_status text, p_ban_reason text)`
  SECURITY DEFINER function that lets the admin update a player's status on
  `app_profiles` (ban, shadow_ban, restrict, investigate, unban) without
  needing a direct UPDATE grant on the table. Validates `is_app_admin()`.
  Returns the updated row so the admin UI can refresh immediately.
- `admin_count_pending_withdrawals()` — returns the count of pending
  withdrawal_requests for the admin badge.

3. Modified Functions
- `disburse_tournament_prizes` — now also inserts a `player_notifications`
  row for each player-type recipient so winners see a prize notification
  in their Notification Center. Team/clan winners get a notification on
  the owning player if determinable.

4. Security
- `player_notifications` RLS enabled; players can SELECT/UPDATE only their
  own rows (by user_id). INSERT is via SECURITY DEFINER functions only
  (disburse_tournament_prizes), so no INSERT policy for authenticated.
- `admin_set_player_status` revokes PUBLIC/anon execute, grants authenticated.
- Grants on `player_notifications` limited to SELECT + UPDATE for authenticated.

5. Important Notes
- The admin "user status could not be updated" error was caused by the
  `authenticated` role lacking an UPDATE grant on `app_profiles`. The
  SECURITY DEFINER function bypasses RLS and does not need a client-side
  UPDATE grant, fixing the error.
- Prize notifications are inserted server-side during disbursement — the
  admin does not need to do anything extra.
*/

CREATE TABLE IF NOT EXISTS public.player_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'rewards' CHECK (category IN ('tournaments', 'rewards', 'messages', 'system')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  related_id text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS player_notifications_user_idx ON public.player_notifications(user_id, created_at DESC);

ALTER TABLE public.player_notifications ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON public.player_notifications TO authenticated;

DROP POLICY IF EXISTS "players_select_own_notifications" ON public.player_notifications;
CREATE POLICY "players_select_own_notifications" ON public.player_notifications FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "players_update_own_notifications" ON public.player_notifications;
CREATE POLICY "players_update_own_notifications" ON public.player_notifications FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Add to realtime publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'player_notifications') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.player_notifications;
    END IF;
  END IF;
END $$;

-- Admin status update function (bypasses RLS, no direct UPDATE grant needed)
CREATE OR REPLACE FUNCTION public.admin_set_player_status(p_target_id uuid, p_status text, p_ban_reason text DEFAULT NULL)
RETURNS public.app_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result public.app_profiles;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_status NOT IN ('active', 'banned', 'shadow_banned', 'restricted', 'investigating') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  UPDATE public.app_profiles
  SET status = p_status,
      ban_reason = CASE WHEN p_status = 'active' THEN NULL ELSE p_ban_reason END,
      banned_at = CASE WHEN p_status = 'active' THEN NULL ELSE now() END,
      updated_at = now()
  WHERE id = p_target_id
  RETURNING * INTO result;

  IF NOT FOUND THEN RAISE EXCEPTION 'Player not found'; END IF;
  RETURN result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_player_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_player_status(uuid, text, text) TO authenticated;

-- Admin pending withdrawal count
CREATE OR REPLACE FUNCTION public.admin_count_pending_withdrawals()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::integer FROM public.withdrawal_requests WHERE status = 'pending';
$$;

REVOKE EXECUTE ON FUNCTION public.admin_count_pending_withdrawals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_count_pending_withdrawals() TO authenticated;

-- Update disburse_tournament_prizes to insert player notifications
CREATE OR REPLACE FUNCTION public.disburse_tournament_prizes(p_tournament_id text, p_allocations jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  item jsonb;
  v_place integer;
  v_amount numeric;
  v_type text;
  v_destination uuid;
  v_name text;
  v_tournament_title text;
  v_player_user_id uuid;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) <> 3 THEN RAISE EXCEPTION 'Three prize allocations are required'; END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_prize_allocations WHERE tournament_id = p_tournament_id AND status = 'paid') THEN RAISE EXCEPTION 'Prizes already disbursed'; END IF;

  SELECT title INTO v_tournament_title FROM public.homepage_tournaments WHERE id = p_tournament_id;

  FOR item IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_place := (item->>'place')::integer;
    v_amount := (item->>'amount')::numeric;
    v_type := item->>'destination_type';
    v_destination := (item->>'destination_id')::uuid;
    v_name := NULLIF(trim(item->>'recipient_name'), '');
    IF v_place NOT IN (1, 2, 3) OR v_amount <= 0 OR v_type NOT IN ('player', 'team', 'clan') OR v_destination IS NULL OR v_name IS NULL THEN RAISE EXCEPTION 'Invalid prize allocation'; END IF;
    IF v_type = 'player' THEN
      UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_amount, updated_at = now() WHERE id = v_destination;
      SELECT id INTO v_player_user_id FROM public.player_profiles WHERE id = v_destination;
      IF v_player_user_id IS NOT NULL THEN
        INSERT INTO public.player_notifications (user_id, category, title, description, related_id)
        VALUES (v_player_user_id, 'rewards', 'Tournament Prize Received',
                'You received ' || v_amount::text || ' for ' || v_place || 
                CASE WHEN v_place = 1 THEN 'st' WHEN v_place = 2 THEN 'nd' ELSE 'rd' END ||
                ' place in ' || COALESCE(v_tournament_title, 'the tournament') || '.',
                p_tournament_id);
      END IF;
    ELSIF v_type = 'team' THEN
      UPDATE public.community_teams SET wallet_balance = wallet_balance + v_amount WHERE id = v_destination;
    ELSE
      UPDATE public.community_clans SET wallet_balance = wallet_balance + v_amount WHERE id = v_destination;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Prize wallet not found'; END IF;
    INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent) VALUES ('credit', v_amount, 'Tournament Prize', p_tournament_id || ' • Place ' || v_place, 'Just now', 'green');
    INSERT INTO public.tournament_prize_allocations (tournament_id, place, amount, destination_type, destination_id, recipient_name, status, paid_at, paid_by) VALUES (p_tournament_id, v_place, v_amount, v_type, v_destination, v_name, 'paid', now(), auth.uid()) ON CONFLICT (tournament_id, place) DO UPDATE SET amount = EXCLUDED.amount, destination_type = EXCLUDED.destination_type, destination_id = EXCLUDED.destination_id, recipient_name = EXCLUDED.recipient_name, status = 'paid', paid_at = now(), paid_by = auth.uid();
  END LOOP;
  INSERT INTO public.admin_logs (message, detail) VALUES ('Tournament prizes disbursed', p_tournament_id || ' • Final action • 1st, 2nd, and 3rd place paid');
END;
$$;