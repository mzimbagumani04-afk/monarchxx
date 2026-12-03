/*
# Add saved transaction archives and admin reset controls

1. New table
- `saved_transactions` stores an immutable admin archive of transactions captured before a dashboard reset.
- It records the reset batch, original source, type, player, player ID, amount, currency, date, status, description, and archive time.

2. Modified tables
- `wallet_transactions`, `withdrawal_requests`, `clan_wallet_contributions`, `team_wallet_contributions`, and `wallet_distributions` receive `archived_at`.
- A non-null value removes a record from the active dashboard without deleting it.

3. Reset behavior
- `admin_reset_transactions(p_save, p_clear_player_history)` checks the caller is an app admin.
- When saving is selected, all active dashboard transaction sources are copied into `saved_transactions` first.
- Active source records are then archived in one atomic operation.
- Player wallet history is deleted only when requested; an unsaved reset also discards active wallet history.
- The function returns the archive batch ID and counts.

4. Security
- Row-level security is enabled on `saved_transactions`.
- Only authenticated app admins can read saved transaction archives.
- Only authenticated app admins can execute the reset function.
- No browser-side delete or insert is used for the reset, so the authorization and ordering cannot be bypassed.
*/

ALTER TABLE public.wallet_transactions ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.clan_wallet_contributions ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.team_wallet_contributions ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.wallet_distributions ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE TABLE IF NOT EXISTS public.saved_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reset_batch_id uuid NOT NULL,
  source_id uuid NOT NULL,
  source text NOT NULL,
  transaction_type text NOT NULL,
  player_name text NOT NULL DEFAULT 'Unknown player',
  player_id text,
  amount numeric NOT NULL,
  currency text NOT NULL,
  transaction_date timestamptz NOT NULL,
  status text NOT NULL,
  description text,
  archived_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS saved_transactions_batch_idx ON public.saved_transactions (reset_batch_id);
CREATE INDEX IF NOT EXISTS saved_transactions_currency_date_idx ON public.saved_transactions (currency, transaction_date DESC);

ALTER TABLE public.saved_transactions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.saved_transactions TO authenticated;
DROP POLICY IF EXISTS "admin_read_saved_transactions" ON public.saved_transactions;
CREATE POLICY "admin_read_saved_transactions" ON public.saved_transactions
  FOR SELECT TO authenticated USING (public.is_app_admin());

CREATE OR REPLACE FUNCTION public.admin_reset_transactions(
  p_save boolean,
  p_clear_player_history boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_batch_id uuid := gen_random_uuid();
  v_reset_at timestamptz := now();
  v_saved_count integer := 0;
  v_wallet_count integer := 0;
  v_withdrawal_count integer := 0;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_save THEN
    INSERT INTO public.saved_transactions (
      reset_batch_id, source_id, source, transaction_type, player_name, player_id,
      amount, currency, transaction_date, status, description, archived_at
    )
    SELECT v_batch_id, wt.id, 'Wallet',
      CASE
        WHEN wt.direction = 'credit' AND lower(coalesce(wt.tag, '') || ' ' || coalesce(wt.title, '')) LIKE '%deposit%' THEN 'Deposit'
        WHEN wt.direction = 'debit' AND lower(coalesce(wt.tag, '') || ' ' || coalesce(wt.title, '')) LIKE '%withdraw%' THEN 'Withdrawal'
        WHEN wt.direction = 'debit' AND lower(coalesce(wt.tag, '') || ' ' || coalesce(wt.title, '')) LIKE '%entry%' THEN 'Entry Fee'
        WHEN wt.direction = 'credit' AND lower(coalesce(wt.tag, '') || ' ' || coalesce(wt.title, '')) LIKE '%prize%' THEN 'Prize Payout'
        ELSE CASE WHEN wt.direction = 'credit' THEN 'Credit' ELSE 'Debit' END
      END,
      coalesce(pp.username, split_part(ap.email, '@', 1), 'Unknown player'),
      coalesce(wt.player_id, pp.player_id), wt.amount, coalesce(wt.currency, 'ZAR'),
      coalesce(nullif(wt.occurred_at, 'Just now')::timestamptz, wt.created_at), 'Completed',
      coalesce(wt.description, wt.title), v_reset_at
    FROM public.wallet_transactions wt
    LEFT JOIN public.player_profiles pp ON pp.id = wt.user_id
    LEFT JOIN public.app_profiles ap ON ap.id = wt.user_id
    WHERE wt.archived_at IS NULL;

    INSERT INTO public.saved_transactions (
      reset_batch_id, source_id, source, transaction_type, player_name, player_id,
      amount, currency, transaction_date, status, description, archived_at
    )
    SELECT v_batch_id, wr.id, 'Withdrawal', 'Withdrawal',
      coalesce(pp.username, split_part(ap.email, '@', 1), 'Unknown player'), pp.player_id,
      wr.amount, coalesce(wr.currency, 'ZAR'), wr.requested_at,
      initcap(wr.status), coalesce(wr.decline_reason, 'Withdrawal request'), v_reset_at
    FROM public.withdrawal_requests wr
    LEFT JOIN public.player_profiles pp ON pp.id = wr.user_id
    LEFT JOIN public.app_profiles ap ON ap.id = wr.user_id
    WHERE wr.archived_at IS NULL;

    INSERT INTO public.saved_transactions (
      reset_batch_id, source_id, source, transaction_type, player_name, player_id,
      amount, currency, transaction_date, status, description, archived_at
    )
    SELECT v_batch_id, c.id, 'Clan Wallet', 'Contribution',
      coalesce(pp.username, split_part(ap.email, '@', 1), 'Unknown player'), pp.player_id,
      c.amount, coalesce(c.base_currency, c.payer_currency, 'ZAR'), c.created_at, 'Completed', c.reason, v_reset_at
    FROM public.clan_wallet_contributions c
    LEFT JOIN public.player_profiles pp ON pp.id = c.user_id
    LEFT JOIN public.app_profiles ap ON ap.id = c.user_id
    WHERE c.archived_at IS NULL;

    INSERT INTO public.saved_transactions (
      reset_batch_id, source_id, source, transaction_type, player_name, player_id,
      amount, currency, transaction_date, status, description, archived_at
    )
    SELECT v_batch_id, c.id, 'Team Wallet', 'Contribution',
      coalesce(pp.username, split_part(ap.email, '@', 1), 'Unknown player'), pp.player_id,
      c.amount, coalesce(c.base_currency, c.payer_currency, 'ZAR'), c.created_at, 'Completed', c.reason, v_reset_at
    FROM public.team_wallet_contributions c
    LEFT JOIN public.player_profiles pp ON pp.id = c.user_id
    LEFT JOIN public.app_profiles ap ON ap.id = c.user_id
    WHERE c.archived_at IS NULL;

    INSERT INTO public.saved_transactions (
      reset_batch_id, source_id, source, transaction_type, player_name, player_id,
      amount, currency, transaction_date, status, description, archived_at
    )
    SELECT v_batch_id, d.id, d.source_type, 'Prize Payout', coalesce(d.recipient_name, 'Unknown player'),
      pp.player_id, d.amount, 'ZAR', d.created_at, 'Completed', 'Wallet distribution', v_reset_at
    FROM public.wallet_distributions d
    LEFT JOIN public.player_profiles pp ON pp.id = d.to_user_id
    WHERE d.archived_at IS NULL;

    SELECT count(*) INTO v_saved_count FROM public.saved_transactions WHERE reset_batch_id = v_batch_id;
  END IF;

  UPDATE public.wallet_transactions SET archived_at = v_reset_at WHERE archived_at IS NULL;
  GET DIAGNOSTICS v_wallet_count = ROW_COUNT;
  UPDATE public.withdrawal_requests SET archived_at = v_reset_at WHERE archived_at IS NULL;
  GET DIAGNOSTICS v_withdrawal_count = ROW_COUNT;
  UPDATE public.clan_wallet_contributions SET archived_at = v_reset_at WHERE archived_at IS NULL;
  UPDATE public.team_wallet_contributions SET archived_at = v_reset_at WHERE archived_at IS NULL;
  UPDATE public.wallet_distributions SET archived_at = v_reset_at WHERE archived_at IS NULL;

  IF p_clear_player_history OR NOT p_save THEN
    DELETE FROM public.wallet_transactions WHERE archived_at = v_reset_at;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'batch_id', v_batch_id,
    'saved_count', v_saved_count,
    'wallet_count', v_wallet_count,
    'withdrawal_count', v_withdrawal_count,
    'player_history_cleared', p_clear_player_history OR NOT p_save
  );
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_transactions(boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_transactions(boolean, boolean) TO authenticated;
