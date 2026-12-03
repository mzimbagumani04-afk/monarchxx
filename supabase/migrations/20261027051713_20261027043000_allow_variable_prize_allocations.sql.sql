/*
# Allow 1-3 prize allocations in disburse_tournament_prizes

1. Modified Functions
- `disburse_tournament_prizes` — now accepts 1 to 3 prize allocations
  instead of requiring exactly 3. This supports "Winner Takes All"
  tournaments where only 1st place receives a prize.
  - Validates that the array has between 1 and 3 items.
  - Each item must still have valid place (1-3), amount > 0, type, id, and name.
  - Prize notifications are inserted for each player-type recipient as before.

2. Security
- No security changes (function is already admin-only SECURITY DEFINER).

3. Important Notes
- This replaces the previous version entirely.
- Tournaments with only a 1st-place prize now disburse correctly.
*/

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
  v_count integer;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF jsonb_typeof(p_allocations) <> 'array' THEN RAISE EXCEPTION 'Prize allocations must be an array'; END IF;
  v_count := jsonb_array_length(p_allocations);
  IF v_count < 1 OR v_count > 3 THEN RAISE EXCEPTION 'Between 1 and 3 prize allocations are required'; END IF;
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
  INSERT INTO public.admin_logs (message, detail) VALUES ('Tournament prizes disbursed', p_tournament_id || ' • Final action • ' || v_count || ' place(s) paid');
END;
$$;