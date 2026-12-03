/*
# Create Tournament Live manager data and protected actions

1. New Tables
- `tournament_screenshot_submissions` stores real player-uploaded match proof, its match, and review state.
- `tournament_prize_allocations` stores the selected first, second, and third place wallet destinations and final payout state.

2. Modified Tables
- `tournament_matches` remains the live bracket source and is included in realtime when available.

3. Security
- Players may submit only their own proof records.
- Admins may read the manager data.
- Screenshot review, bracket-result changes, and prize disbursement are validated by SECURITY DEFINER functions using `is_app_admin()`.
- Prize payouts lock the destination wallet, prevent duplicate disbursement, and write an audit log.

4. Important Notes
- No teams, screenshots, or prize recipients are seeded. The page renders only records that exist in the database.
- Storage uses the existing authenticated `community-media` bucket; the browser stores only the resulting public image URL.
*/

CREATE TABLE IF NOT EXISTS public.tournament_screenshot_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text NOT NULL REFERENCES public.homepage_tournaments(id) ON DELETE CASCADE,
  match_id uuid REFERENCES public.tournament_matches(id) ON DELETE SET NULL,
  submitted_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'match', 'mismatch')),
  reviewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.tournament_prize_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id text NOT NULL REFERENCES public.homepage_tournaments(id) ON DELETE CASCADE,
  place integer NOT NULL CHECK (place IN (1, 2, 3)),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  destination_type text NOT NULL CHECK (destination_type IN ('player', 'team', 'clan')),
  destination_id uuid NOT NULL,
  recipient_name text NOT NULL,
  status text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'paid')),
  paid_at timestamptz,
  paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tournament_id, place)
);

CREATE INDEX IF NOT EXISTS tournament_screenshot_queue_idx ON public.tournament_screenshot_submissions(tournament_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS tournament_prize_allocations_tournament_idx ON public.tournament_prize_allocations(tournament_id, place);

ALTER TABLE public.tournament_screenshot_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_prize_allocations ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.tournament_screenshot_submissions TO authenticated;
GRANT INSERT ON public.tournament_screenshot_submissions TO authenticated;
GRANT SELECT ON public.tournament_prize_allocations TO authenticated;

DROP POLICY IF EXISTS "players_read_tournament_proof" ON public.tournament_screenshot_submissions;
CREATE POLICY "players_read_tournament_proof" ON public.tournament_screenshot_submissions FOR SELECT TO authenticated USING (submitted_by = auth.uid() OR public.is_app_admin());
DROP POLICY IF EXISTS "players_insert_tournament_proof" ON public.tournament_screenshot_submissions;
CREATE POLICY "players_insert_tournament_proof" ON public.tournament_screenshot_submissions FOR INSERT TO authenticated WITH CHECK (submitted_by = auth.uid());
DROP POLICY IF EXISTS "admins_read_prize_allocations" ON public.tournament_prize_allocations;
CREATE POLICY "admins_read_prize_allocations" ON public.tournament_prize_allocations FOR SELECT TO authenticated USING (public.is_app_admin());

CREATE OR REPLACE FUNCTION public.review_tournament_screenshot(p_submission_id uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_status NOT IN ('match', 'mismatch') THEN RAISE EXCEPTION 'Invalid review status'; END IF;
  UPDATE public.tournament_screenshot_submissions
  SET status = p_status, review_note = NULLIF(trim(p_note), ''), reviewer_id = auth.uid(), reviewed_at = now()
  WHERE id = p_submission_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_tournament_match_result(p_match_id uuid, p_winner text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_winner IS NULL OR length(trim(p_winner)) = 0 THEN RAISE EXCEPTION 'Invalid winner'; END IF;
  UPDATE public.tournament_matches SET winner = trim(p_winner), status = 'completed', updated_at = now() WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match not found'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.disburse_tournament_prizes(p_tournament_id text, p_allocations jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  item jsonb;
  v_place integer;
  v_amount numeric;
  v_type text;
  v_destination uuid;
  v_name text;
  v_status text;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) <> 3 THEN RAISE EXCEPTION 'Three prize allocations are required'; END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_prize_allocations WHERE tournament_id = p_tournament_id AND status = 'paid') THEN RAISE EXCEPTION 'Prizes already disbursed'; END IF;

  FOR item IN SELECT * FROM jsonb_array_elements(p_allocations) LOOP
    v_place := (item->>'place')::integer;
    v_amount := (item->>'amount')::numeric;
    v_type := item->>'destination_type';
    v_destination := (item->>'destination_id')::uuid;
    v_name := NULLIF(trim(item->>'recipient_name'), '');
    IF v_place NOT IN (1, 2, 3) OR v_amount <= 0 OR v_type NOT IN ('player', 'team', 'clan') OR v_destination IS NULL OR v_name IS NULL THEN RAISE EXCEPTION 'Invalid prize allocation'; END IF;
    IF v_type = 'player' THEN UPDATE public.player_profiles SET wallet_balance = wallet_balance + v_amount, updated_at = now() WHERE id = v_destination;
    ELSIF v_type = 'team' THEN UPDATE public.community_teams SET wallet_balance = wallet_balance + v_amount WHERE id = v_destination;
    ELSE UPDATE public.community_clans SET wallet_balance = wallet_balance + v_amount WHERE id = v_destination;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Prize wallet not found'; END IF;
    INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent) VALUES ('credit', v_amount, 'Tournament Prize', p_tournament_id || ' • Place ' || v_place, 'Just now', 'green');
    INSERT INTO public.tournament_prize_allocations (tournament_id, place, amount, destination_type, destination_id, recipient_name, status, paid_at, paid_by) VALUES (p_tournament_id, v_place, v_amount, v_type, v_destination, v_name, 'paid', now(), auth.uid()) ON CONFLICT (tournament_id, place) DO UPDATE SET amount = EXCLUDED.amount, destination_type = EXCLUDED.destination_type, destination_id = EXCLUDED.destination_id, recipient_name = EXCLUDED.recipient_name, status = 'paid', paid_at = now(), paid_by = auth.uid();
  END LOOP;
  INSERT INTO public.admin_logs (message, detail) VALUES ('Tournament prizes disbursed', p_tournament_id || ' • Final action • 1st, 2nd, and 3rd place paid');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.review_tournament_screenshot(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_tournament_match_result(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.disburse_tournament_prizes(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_tournament_screenshot(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_tournament_match_result(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.disburse_tournament_prizes(text, jsonb) TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tournament_matches') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_matches; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'tournament_screenshot_submissions') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_screenshot_submissions; END IF;
  END IF;
END $$;