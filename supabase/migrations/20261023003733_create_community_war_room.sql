/*
# Create Community War Room data

1. New Tables
- `community_posts` stores public community posts, including author, copy, optional media, reaction counts, and squad availability.
- `community_clans` stores public active clans, member counts, live status, and accent styling.
2. Seed Data
- Adds the two screenshot-inspired posts from Ghost_za and SniperQueen.
- Adds Monarch Elites, ZA Snipers, and Gold Diggers as active clans.
3. Security
- Enables row-level security on both tables.
- Grants the no-auth public app read and update access for shared interactions.
- Adds separate CRUD policies for anon and authenticated roles.
4. Important Notes
- This is a single-tenant public community experience without a sign-in screen.
- Likes, comments, and joined-clan state are stored in the shared tables so they persist across reloads.
*/

CREATE TABLE IF NOT EXISTS public.community_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author text NOT NULL,
  author_tag text NOT NULL,
  body text NOT NULL,
  media_url text,
  media_duration text,
  likes integer NOT NULL DEFAULT 0 CHECK (likes >= 0),
  comments integer NOT NULL DEFAULT 0 CHECK (comments >= 0),
  squad_label text,
  squad_spots text,
  accent text NOT NULL DEFAULT 'cyan',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.community_clans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  members integer NOT NULL DEFAULT 0 CHECK (members >= 0),
  is_live boolean NOT NULL DEFAULT true,
  accent text NOT NULL DEFAULT 'cyan',
  joined boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_clans ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_posts TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_clans TO anon, authenticated;

DROP POLICY IF EXISTS "public_read_community_posts" ON public.community_posts;
CREATE POLICY "public_read_community_posts" ON public.community_posts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_community_posts" ON public.community_posts;
CREATE POLICY "public_insert_community_posts" ON public.community_posts FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_community_posts" ON public.community_posts;
CREATE POLICY "public_update_community_posts" ON public.community_posts FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_community_posts" ON public.community_posts;
CREATE POLICY "public_delete_community_posts" ON public.community_posts FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "public_read_community_clans" ON public.community_clans;
CREATE POLICY "public_read_community_clans" ON public.community_clans FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "public_insert_community_clans" ON public.community_clans;
CREATE POLICY "public_insert_community_clans" ON public.community_clans FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "public_update_community_clans" ON public.community_clans;
CREATE POLICY "public_update_community_clans" ON public.community_clans FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "public_delete_community_clans" ON public.community_clans;
CREATE POLICY "public_delete_community_clans" ON public.community_clans FOR DELETE TO anon, authenticated USING (true);

INSERT INTO public.community_posts (author, author_tag, body, media_duration, likes, comments, squad_label, squad_spots, accent)
SELECT 'Ghost', '@Ghost_za', 'Clutch 1v4 in CODM BR yesterday', '0:28', 234, 18, NULL, NULL, 'cyan'
WHERE NOT EXISTS (SELECT 1 FROM public.community_posts WHERE author_tag = '@Ghost_za');
INSERT INTO public.community_posts (author, author_tag, body, likes, comments, squad_label, squad_spots, accent)
SELECT 'SniperQueen', '@SniperQueen', 'Looking for squad for R500 tourney tonight', 45, 7, 'Squad', '3/4 spots', 'purple'
WHERE NOT EXISTS (SELECT 1 FROM public.community_posts WHERE author_tag = '@SniperQueen');

INSERT INTO public.community_clans (name, members, accent)
SELECT 'Monarch Elites', 1240, 'green'
WHERE NOT EXISTS (SELECT 1 FROM public.community_clans WHERE name = 'Monarch Elites');
INSERT INTO public.community_clans (name, members, accent)
SELECT 'ZA Snipers', 892, 'cyan'
WHERE NOT EXISTS (SELECT 1 FROM public.community_clans WHERE name = 'ZA Snipers');
INSERT INTO public.community_clans (name, members, accent)
SELECT 'Gold Diggers', 634, 'green'
WHERE NOT EXISTS (SELECT 1 FROM public.community_clans WHERE name = 'Gold Diggers');