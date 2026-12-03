/*
# Fix complete_withdrawal — read currency before using it

The previous version referenced updated_request.currency before the UPDATE
that populates it. Fix: fetch the withdrawal's currency first, then use it
to select the correct wallet balance column.
*/

CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_request_id uuid)
RETURNS public.withdrawal_requests
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  updated_request public.withdrawal_requests;
  v_balance numeric;
  v_currency text;
BEGIN
IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;

-- Fetch the withdrawal's currency first so we know which wallet to check
SELECT wr.currency INTO v_currency FROM public.withdrawal_requests wr WHERE wr.id = p_request_id;

IF v_currency = 'USD' THEN
  SELECT pp.wallet_balance_usd INTO v_balance FROM public.player_profiles pp JOIN public.withdrawal_requests wr ON wr.user_id = pp.id WHERE wr.id = p_request_id FOR UPDATE;
ELSE
  SELECT pp.wallet_balance INTO v_balance FROM public.player_profiles pp JOIN public.withdrawal_requests wr ON wr.user_id = pp.id WHERE wr.id = p_request_id FOR UPDATE;
END IF;

UPDATE public.withdrawal_requests SET status = 'successful', successful_at = now(), processed_at = now(), updated_at = now() WHERE id = p_request_id AND status = 'approved' RETURNING * INTO updated_request;
IF updated_request.id IS NULL THEN RAISE EXCEPTION 'Request is not approved'; END IF;
IF v_balance IS NULL OR v_balance < updated_request.amount THEN RAISE EXCEPTION 'Insufficient balance for withdrawal'; END IF;

IF updated_request.currency = 'USD' THEN
  UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id;
ELSE
  UPDATE public.player_profiles SET wallet_balance = wallet_balance - updated_request.amount, updated_at = now() WHERE id = updated_request.user_id;
END IF;

INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent, currency) VALUES ('debit', updated_request.amount, 'Withdrawal', 'Successful withdrawal', 'Just now', 'red', updated_request.currency);
RETURN updated_request;
END;
$$;
