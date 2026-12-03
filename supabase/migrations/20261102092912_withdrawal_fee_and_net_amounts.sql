-- Withdrawal fee and net amounts
--
-- Adds fee_amount (2.5% of the requested amount, rounded to cents) and net_amount (what the player receives) as stored generated columns on withdrawal_requests. The requested amount is still what is debited from the player's wallet; the fee goes to the admin wallet on completion, and the net is what the admin pays out.
--
-- Players can no longer insert withdrawal rows directly; request_withdrawal (SECURITY DEFINER) is the only entry point and enforces balance, currency lock, Player ID and payout details.

ALTER TABLE public.withdrawal_requests
  ADD COLUMN IF NOT EXISTS fee_amount numeric GENERATED ALWAYS AS (round(amount * 0.025, 2)) STORED,
  ADD COLUMN IF NOT EXISTS net_amount numeric GENERATED ALWAYS AS (amount - round(amount * 0.025, 2)) STORED;

CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_request_id uuid)
RETURNS withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE updated_request public.withdrawal_requests; v_balance numeric; v_currency text; v_player_id text; v_game_tag text;
BEGIN
IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
SELECT wr.currency, pp.player_id, pp.game_tag, CASE WHEN wr.currency = 'USD' THEN pp.wallet_balance_usd ELSE pp.wallet_balance END INTO v_currency, v_player_id, v_game_tag, v_balance FROM public.withdrawal_requests wr JOIN public.player_profiles pp ON pp.id = wr.user_id WHERE wr.id = p_request_id FOR UPDATE;
UPDATE public.withdrawal_requests SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now() WHERE id = p_request_id AND status = 'approved' RETURNING * INTO updated_request;
IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not approved'; END IF;
IF v_balance IS NULL OR v_balance < updated_request.amount THEN RAISE EXCEPTION 'Insufficient balance for withdrawal'; END IF;
IF updated_request.currency = 'USD' THEN UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id; ELSE UPDATE public.player_profiles SET wallet_balance = wallet_balance - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id; END IF;
INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency) VALUES (updated_request.user_id, v_player_id, v_game_tag, 'debit', updated_request.amount, 'Withdrawal', 'Withdrawal', 'Successful withdrawal', 'Just now', 'red', updated_request.currency);
PERFORM public.add_admin_wallet_fee(updated_request.currency, updated_request.fee_amount, 'Withdrawal fee', updated_request.id::text);
RETURN updated_request;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.complete_withdrawal(uuid) FROM PUBLIC, anon;

DROP POLICY IF EXISTS players_insert_own_withdrawal_requests ON public.withdrawal_requests;
REVOKE INSERT ON public.withdrawal_requests FROM anon, authenticated;
