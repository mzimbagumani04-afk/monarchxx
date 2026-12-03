/*
# Force wallet currency from country (South Africa = ZAR, everyone else = USD)

1. Behavior change
- A player's wallet currency is now derived from their country, not chosen manually.
- South Africa => ZAR. Every other country => USD.
- This applies to existing accounts and to every new account created afterwards.
- Entry fees, prizes, deposits, and withdrawals follow the player's locked currency.

2. Backfill
- Updates app_profiles.currency and player_profiles.currency for every existing player
  based on the stored country. South Africa becomes ZAR; all other countries become USD.
- Rows with no country keep their existing currency so we never silently downgrade a wallet.

3. Function change
- save_player_registration now ignores the p_currency argument and derives the currency
  from p_country. The argument stays in the signature so existing callers keep working.
- create_player_profile leaves currency at its safe default until registration runs.

4. No data loss
- Wallet balances are not moved or converted. Only the currency label changes to match
  the country, which determines which balance column (wallet_balance vs wallet_balance_usd)
  the player reads and transacts in going forward.
*/

UPDATE public.app_profiles
SET currency = CASE WHEN lower(btrim(country)) = 'south africa' THEN 'ZAR' ELSE 'USD' END,
    updated_at = now()
WHERE country IS NOT NULL AND btrim(country) <> '';

UPDATE public.player_profiles pp
SET currency = ap.currency,
    updated_at = now()
FROM public.app_profiles ap
WHERE pp.id = ap.id AND ap.currency IS NOT NULL;

CREATE OR REPLACE FUNCTION public.save_player_registration(
  p_player_id text,
  p_first_name text,
  p_surname text,
  p_game_tag text,
  p_currency text,
  p_country text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_currency text;
BEGIN
  IF p_player_id !~ '^CM[0-9]{5}MC$'
     OR p_first_name IS NULL OR btrim(p_first_name) = ''
     OR p_surname IS NULL OR btrim(p_surname) = ''
     OR p_game_tag IS NULL OR btrim(p_game_tag) = ''
     OR p_country IS NULL OR btrim(p_country) = '' THEN
    RAISE EXCEPTION 'Invalid player registration details';
  END IF;

  v_currency := CASE WHEN lower(btrim(p_country)) = 'south africa' THEN 'ZAR' ELSE 'USD' END;

  UPDATE public.app_profiles
  SET player_id = p_player_id,
      first_name = btrim(p_first_name),
      surname = btrim(p_surname),
      game_tag = btrim(p_game_tag),
      currency = v_currency,
      country = btrim(p_country),
      display_name = btrim(p_game_tag),
      updated_at = now()
  WHERE id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player profile not found';
  END IF;

  UPDATE public.player_profiles
  SET currency = v_currency,
      country = btrim(p_country),
      updated_at = now()
  WHERE id = auth.uid();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_player_registration(text, text, text, text, text, text) TO authenticated;
