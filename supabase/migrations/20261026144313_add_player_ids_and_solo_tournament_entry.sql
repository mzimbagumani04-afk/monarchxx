/*
# Add Player IDs and atomic solo tournament entry

1. Modified Tables
- `player_profiles`: adds `player_id`, a unique immutable public identifier in the CM#####MC format. Existing rows are backfilled and future profiles receive an ID automatically.
- `player_tournament_entries`: direct client writes are removed so paid entries must use the server transaction.

2. New Functions
- `generate_player_id()` creates collision-checked Player IDs.
- `protect_player_id()` prevents a caller from changing or supplying an existing Player ID.
- `enter_solo_tournament()` validates the signed-in player's ID, reads the live admin fee, checks the personal wallet, deducts the fee atomically, records the entry, and logs the debit.

3. Security
- Player IDs are generated and protected by database triggers.
- Solo entry runs as a SECURITY DEFINER function with auth.uid() ownership checks and a row lock on the player's profile.
- Direct INSERT and DELETE access to player_tournament_entries is revoked from authenticated clients; the existing team/clan RPC remains unchanged.
- The solo RPC is callable only by authenticated users.

4. Important Notes
- No existing player, wallet, or tournament data is deleted.
- The entry fee is always read from homepage_tournaments inside the transaction; client-supplied totals are ignored.
- Insufficient funds and invalid IDs return a neutral user-safe message.
*/

ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS player_id text;

CREATE OR REPLACE FUNCTION public.generate_player_id()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  candidate text;
BEGIN
  LOOP
    candidate := 'CM' || lpad(floor(random() * 100000)::int::text, 5, '0') || 'MC';
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE player_id = candidate);
  END LOOP;
  RETURN candidate;
END;
$$;

UPDATE public.player_profiles
SET player_id = public.generate_player_id()
WHERE player_id IS NULL;

ALTER TABLE public.player_profiles
  ALTER COLUMN player_id SET DEFAULT public.generate_player_id(),
  ALTER COLUMN player_id SET NOT NULL;

ALTER TABLE public.player_profiles
  DROP CONSTRAINT IF EXISTS player_profiles_player_id_format;
ALTER TABLE public.player_profiles
  ADD CONSTRAINT player_profiles_player_id_format CHECK (player_id ~ '^CM[0-9]{5}MC$');

CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_player_id_key
  ON public.player_profiles(player_id);

CREATE OR REPLACE FUNCTION public.protect_player_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.player_id := public.generate_player_id();
  ELSE
    NEW.player_id := OLD.player_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_player_id_on_profile ON public.player_profiles;
CREATE TRIGGER protect_player_id_on_profile
BEFORE INSERT OR UPDATE ON public.player_profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_player_id();

REVOKE INSERT, DELETE ON public.player_tournament_entries FROM authenticated;

CREATE OR REPLACE FUNCTION public.enter_solo_tournament(
  p_tournament_id text,
  p_player_id text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_player_id text;
  v_balance numeric(12,2);
  v_fee numeric(12,2);
  v_title text;
  v_existing uuid;
  v_entry uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Please sign in before entering.');
  END IF;

  SELECT player_id, wallet_balance
  INTO v_player_id, v_balance
  FROM public.player_profiles
  WHERE id = v_user_id
    AND upper(player_id) = upper(trim(p_player_id))
  FOR UPDATE;

  IF v_player_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'That Player ID is not valid for this account.');
  END IF;

  SELECT entry_fee, title
  INTO v_fee, v_title
  FROM public.homepage_tournaments
  WHERE id = p_tournament_id;

  IF v_title IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'This tournament is no longer available.');
  END IF;

  v_fee := coalesce(v_fee, 0);

  SELECT id INTO v_existing
  FROM public.player_tournament_entries
  WHERE user_id = v_user_id AND tournament_id = p_tournament_id;

  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'You are already entered in this tournament.');
  END IF;

  IF coalesce(v_balance, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'message', 'Insufficient funds. Please add funds to your wallet before entering.');
  END IF;

  UPDATE public.player_profiles
  SET wallet_balance = wallet_balance - v_fee,
      updated_at = now()
  WHERE id = v_user_id;

  INSERT INTO public.player_tournament_entries (user_id, tournament_id)
  VALUES (v_user_id, p_tournament_id)
  RETURNING id INTO v_entry;

  INSERT INTO public.wallet_transactions (direction, amount, title, description, occurred_at, accent)
  VALUES ('debit', v_fee, 'Solo Tournament Entry', 'Entry fee — ' || v_title, 'Just now', 'red');

  RETURN jsonb_build_object('success', true, 'entry_id', v_entry, 'fee', v_fee, 'message', 'Entry confirmed. Your fee has been deducted.');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_player_id() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_player_id() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enter_solo_tournament(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enter_solo_tournament(text, text) TO authenticated;
