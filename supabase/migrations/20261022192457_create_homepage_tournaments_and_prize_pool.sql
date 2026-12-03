/*
# Create homepage tournaments and prize pool tables

1. New Tables
- `homepage_tournaments` stores the tournament cards shown on the public homepage: title, subtitle, prize amount and currency, game mode, start time text, player count text, image URL, featured flag, live badge flag, and sort order.
- `homepage_prize_pool` stores the weekly prize pool banner amount shown on the public homepage.

2. Seed Data
- Seeds 5 tournaments matching the current hardcoded data in App.tsx (CODM MP, CODM BR, Fortnite, PUBG Mobile, Free Fire).
- Seeds one prize pool row with R1500.

3. Security
- Both tables get RLS enabled with shared anon+authenticated CRUD policies (no-login owner workspace).
- The `tournament-media` bucket is extended to accept image types for tournament card thumbnails (already done in a prior migration).

4. Important Notes
- `homepage_tournaments` is separate from `admin_tournaments` (which tracks operational tournament status). This table controls what appears on the public-facing homepage cards.
- `sort_order` controls card display order on the homepage (lower = first).
- `is_live` controls whether the LIVE badge appears on the card.
*/

CREATE TABLE IF NOT EXISTS public.homepage_tournaments (
  id text PRIMARY KEY,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  prize_amount numeric(12,2) NOT NULL DEFAULT 0,
  prize_currency text NOT NULL DEFAULT 'R',
  mode text NOT NULL DEFAULT '',
  starts text NOT NULL DEFAULT '',
  players text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  featured boolean NOT NULL DEFAULT false,
  is_live boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.homepage_prize_pool (
  id text PRIMARY KEY,
  amount numeric(12,2) NOT NULL DEFAULT 1500,
  currency text NOT NULL DEFAULT 'R',
  countdown_text text NOT NULL DEFAULT 'Ends in 2d 14h 32m',
  players_joined integer NOT NULL DEFAULT 128,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.homepage_tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homepage_prize_pool ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.homepage_tournaments TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.homepage_prize_pool TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_homepage_tournaments" ON public.homepage_tournaments;
CREATE POLICY "shared_select_homepage_tournaments" ON public.homepage_tournaments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_homepage_tournaments" ON public.homepage_tournaments;
CREATE POLICY "shared_insert_homepage_tournaments" ON public.homepage_tournaments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_homepage_tournaments" ON public.homepage_tournaments;
CREATE POLICY "shared_update_homepage_tournaments" ON public.homepage_tournaments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_homepage_tournaments" ON public.homepage_tournaments;
CREATE POLICY "shared_delete_homepage_tournaments" ON public.homepage_tournaments FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "shared_select_homepage_prize_pool" ON public.homepage_prize_pool;
CREATE POLICY "shared_select_homepage_prize_pool" ON public.homepage_prize_pool FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "shared_insert_homepage_prize_pool" ON public.homepage_prize_pool;
CREATE POLICY "shared_insert_homepage_prize_pool" ON public.homepage_prize_pool FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "shared_update_homepage_prize_pool" ON public.homepage_prize_pool;
CREATE POLICY "shared_update_homepage_prize_pool" ON public.homepage_prize_pool FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "shared_delete_homepage_prize_pool" ON public.homepage_prize_pool;
CREATE POLICY "shared_delete_homepage_prize_pool" ON public.homepage_prize_pool FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.homepage_prize_pool (id, amount, currency, countdown_text, players_joined)
VALUES ('global', 1500, 'R', 'Ends in 2d 14h 32m', 128)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.homepage_tournaments (id, title, subtitle, prize_amount, prize_currency, mode, starts, players, image_url, featured, is_live, sort_order)
VALUES
  ('codm-mp', 'CODM MP', 'Call of Duty Mobile Multiplayer', 500, 'R', '5v5', 'Starting in 1h 10m', '32/40 players', 'https://images.pexels.com/photos/34753710/pexels-photo-34753710.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', true, true, 1),
  ('codm-br', 'CODM BR', 'Call of Duty Mobile Battle Royale', 700, 'R', 'Battle Royale', 'Starting in 2h 30m', '78/100 players', 'https://images.pexels.com/photos/19454462/pexels-photo-19454462.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', true, true, 2),
  ('fortnite-friday', 'Fortnite', '', 300, 'R', 'Solo', 'Starting in 3h 20m', '18/50 players', 'https://images.pexels.com/photos/4168539/pexels-photo-4168539.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', false, true, 3),
  ('pubg-mobile', 'PUBG Mobile', '', 400, 'R', 'Squad', 'Starting in 45m', '6/8 players', 'https://images.pexels.com/photos/9268592/pexels-photo-9268592.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', false, true, 4),
  ('free-fire', 'Free Fire', '', 300, 'R', 'Solo', 'Starting tomorrow • 10:00', '24/30 players', 'https://images.pexels.com/photos/6090926/pexels-photo-6090926.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', false, true, 5)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS homepage_tournaments_sort_order_idx ON public.homepage_tournaments (sort_order);
