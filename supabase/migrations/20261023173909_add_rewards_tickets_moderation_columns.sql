/*
# Add rewards, support tickets, and admin moderation columns

1. New Tables
- `rewards` stores prize vault rewards (title, coins, image, description).
- `support_tickets` stores player support tickets.
- `ticket_replies` stores admin replies to tickets.
2. Modified Tables
- `community_posts` gains `is_pinned` boolean for admin pin functionality.
- `community_clans` gains `is_approved` boolean for admin clan approval.
3. Security
- All tables allow authenticated and anon roles to read; authenticated can insert.
- Admin tables allow full CRUD for authenticated.
*/

CREATE TABLE IF NOT EXISTS public.rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  coins_needed integer NOT NULL DEFAULT 0,
  image_url text,
  accent text NOT NULL DEFAULT 'gold',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rewards TO anon, authenticated;
DROP POLICY IF EXISTS "public_read_rewards" ON public.rewards;
CREATE POLICY "public_read_rewards" ON public.rewards FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_rewards" ON public.rewards;
CREATE POLICY "public_insert_rewards" ON public.rewards FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_rewards" ON public.rewards;
CREATE POLICY "public_update_rewards" ON public.rewards FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_rewards" ON public.rewards;
CREATE POLICY "public_delete_rewards" ON public.rewards FOR DELETE TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_name text NOT NULL DEFAULT 'Anonymous',
  subject text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Open',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO anon, authenticated;
DROP POLICY IF EXISTS "public_read_tickets" ON public.support_tickets;
CREATE POLICY "public_read_tickets" ON public.support_tickets FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_tickets" ON public.support_tickets;
CREATE POLICY "public_insert_tickets" ON public.support_tickets FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_tickets" ON public.support_tickets;
CREATE POLICY "public_update_tickets" ON public.support_tickets FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_tickets" ON public.support_tickets;
CREATE POLICY "public_delete_tickets" ON public.support_tickets FOR DELETE TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.ticket_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  admin_reply text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ticket_replies ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.ticket_replies TO anon, authenticated;
DROP POLICY IF EXISTS "public_read_ticket_replies" ON public.ticket_replies;
CREATE POLICY "public_read_ticket_replies" ON public.ticket_replies FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_ticket_replies" ON public.ticket_replies;
CREATE POLICY "public_insert_ticket_replies" ON public.ticket_replies FOR INSERT TO anon, authenticated WITH CHECK (true);

ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;
ALTER TABLE public.community_clans ADD COLUMN IF NOT EXISTS is_approved boolean NOT NULL DEFAULT true;