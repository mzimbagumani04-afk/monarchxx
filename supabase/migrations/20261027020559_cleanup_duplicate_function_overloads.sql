-- Drop stale overloads of request_withdrawal and credit_player_wallet
-- that lack the p_currency parameter. The newer overloads with currency
-- validation are the canonical versions used by the app.

DROP FUNCTION IF EXISTS public.request_withdrawal(numeric);
DROP FUNCTION IF EXISTS public.credit_player_wallet(numeric, text);
