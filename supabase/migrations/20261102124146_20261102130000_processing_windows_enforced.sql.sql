/*
Processing windows for deposits and withdrawals

1. What changes
- Stores the daily processing windows in admin settings under the key processing_windows, as a JSON list of start and end times in South African time (Africa/Johannesburg).
- Seeds the default windows: 06:00-08:00, 12:00-14:00 and 18:00-22:00.
- Adds a helper that tells whether the current time falls inside any window.
- Adds triggers so that approving a deposit, approving a withdrawal, or marking a withdrawal as paid is refused outside the windows.

2. Security
- The helper and trigger functions are not callable by app users directly.
- Declining a request is not restricted by the windows.
- Existing approval and payment functions are unchanged; the trigger guards every status change to approved or successful.

3. Notes
- If the processing_windows setting is missing or invalid, processing is refused until an admin saves valid windows.
- Existing data is not modified.
*/

INSERT INTO public.admin_settings (key, value, updated_at)
VALUES (
  'processing_windows',
  '[{"start":"06:00","end":"08:00"},{"start":"12:00","end":"14:00"},{"start":"18:00","end":"22:00"}]',
  now()
)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.processing_window_open(p_at timestamptz DEFAULT now())
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_raw text;
  v_local time;
  w jsonb;
BEGIN
  SELECT value INTO v_raw FROM public.admin_settings WHERE key = 'processing_windows';
  IF v_raw IS NULL THEN
    RETURN false;
  END IF;
  v_local := (p_at AT TIME ZONE 'Africa/Johannesburg')::time;
  FOR w IN SELECT * FROM jsonb_array_elements(v_raw::jsonb) LOOP
    IF v_local >= (w->>'start')::time AND v_local < (w->>'end')::time THEN
      RETURN true;
    END IF;
  END LOOP;
  RETURN false;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.processing_window_open(timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_processing_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN ('approved', 'successful')
     AND NOT public.processing_window_open(now()) THEN
    RAISE EXCEPTION 'Processing is only available during the scheduled processing windows';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.enforce_processing_window() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_deposit_processing_window ON public.deposit_requests;
CREATE TRIGGER enforce_deposit_processing_window
  BEFORE UPDATE ON public.deposit_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_processing_window();

DROP TRIGGER IF EXISTS enforce_withdrawal_processing_window ON public.withdrawal_requests;
CREATE TRIGGER enforce_withdrawal_processing_window
  BEFORE UPDATE ON public.withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_processing_window();
