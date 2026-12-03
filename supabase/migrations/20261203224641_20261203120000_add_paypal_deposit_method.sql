/*
# Add PayPal as a supported deposit method

1. Purpose
- Add PayPal to the existing manual deposit workflow.
- Players can choose PayPal when their wallet is ZAR or USD.
- Administrators can create one active PayPal receiving account for each currency.

2. Modified Tables
- `deposit_accounts`
  - Expands the accepted method values to include `paypal`.
  - Allows `paypal` for both ZAR and USD accounts.
  - Keeps the existing bank, Volet.com, Mini Pay, and Crypto values available to match the current admin and player screens.
- `deposit_requests`
  - Expands the accepted method values to include `paypal`.
  - Allows PayPal requests for both ZAR and USD wallets.

3. Modified Functions
- `approve_deposit_request`
  - Records approved PayPal deposits as `Deposit via PayPal` in wallet history.
  - Records Crypto deposits with their correct label instead of treating them as bank deposits.

4. Security
- Existing row-level security, admin checks, grants, and approval flow remain unchanged.
- PayPal deposits remain manual: an administrator must approve the request before wallet funds are credited.

5. Important Notes
- This does not create an automated PayPal checkout or transfer. The configured PayPal account is displayed to the player, and the existing admin approval process confirms payment.
- No existing accounts, requests, balances, or transaction records are deleted or changed.
*/

ALTER TABLE public.deposit_accounts
  DROP CONSTRAINT IF EXISTS deposit_accounts_method_check,
  DROP CONSTRAINT IF EXISTS deposit_accounts_currency_method_check;

ALTER TABLE public.deposit_accounts
  ADD CONSTRAINT deposit_accounts_method_check
    CHECK (method IN ('bank', 'volet', 'minipay', 'crypto', 'paypal')),
  ADD CONSTRAINT deposit_accounts_currency_method_check
    CHECK (
      (currency = 'ZAR' AND method IN ('bank', 'paypal'))
      OR (currency = 'USD' AND method IN ('volet', 'minipay', 'crypto', 'paypal'))
    );

ALTER TABLE public.deposit_requests
  DROP CONSTRAINT IF EXISTS deposit_requests_method_check,
  DROP CONSTRAINT IF EXISTS deposit_requests_currency_method_check;

ALTER TABLE public.deposit_requests
  ADD CONSTRAINT deposit_requests_method_check
    CHECK (method IN ('bank', 'volet', 'minipay', 'crypto', 'paypal')),
  ADD CONSTRAINT deposit_requests_currency_method_check
    CHECK (
      (currency = 'ZAR' AND method IN ('bank', 'paypal'))
      OR (currency = 'USD' AND method IN ('volet', 'minipay', 'crypto', 'paypal'))
    );

CREATE OR REPLACE FUNCTION public.approve_deposit_request(p_request_id uuid, p_player_id text)
RETURNS public.deposit_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  req public.deposit_requests;
  v_player_id text;
  v_game_tag text;
  updated_request public.deposit_requests;
  v_method_label text;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT * INTO req FROM public.deposit_requests WHERE id = p_request_id FOR UPDATE;
  IF req.id IS NULL OR req.status <> 'pending' THEN RAISE EXCEPTION 'Deposit request is not pending'; END IF;
  SELECT player_id, game_tag INTO v_player_id, v_game_tag FROM public.player_profiles WHERE id = req.user_id FOR UPDATE;
  IF v_player_id IS NULL OR upper(trim(v_player_id)) <> upper(trim(coalesce(p_player_id, ''))) THEN RAISE EXCEPTION 'Player ID does not match this deposit request'; END IF;
  IF req.currency = 'USD' THEN
    UPDATE public.player_profiles SET wallet_balance_usd = wallet_balance_usd + req.amount, updated_at = now() WHERE id = req.user_id;
  ELSE
    UPDATE public.player_profiles SET wallet_balance = wallet_balance + req.amount, updated_at = now() WHERE id = req.user_id;
  END IF;
  v_method_label := CASE req.method
    WHEN 'paypal' THEN 'PayPal'
    WHEN 'volet' THEN 'Volet.com'
    WHEN 'minipay' THEN 'Mini Pay'
    WHEN 'crypto' THEN 'Crypto'
    ELSE 'Bank EFT'
  END;
  INSERT INTO public.wallet_transactions (user_id, player_id, game_tag, direction, amount, title, tag, description, occurred_at, accent, currency)
  VALUES (req.user_id, v_player_id, v_game_tag, 'credit', req.amount, 'Deposit', 'Deposit', 'Deposit via ' || v_method_label, 'Just now', 'green', req.currency);
  UPDATE public.deposit_requests SET status = 'approved', decided_at = now(), decided_by = auth.uid() WHERE id = p_request_id RETURNING * INTO updated_request;
  RETURN updated_request;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.approve_deposit_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_deposit_request(uuid, text) TO authenticated;