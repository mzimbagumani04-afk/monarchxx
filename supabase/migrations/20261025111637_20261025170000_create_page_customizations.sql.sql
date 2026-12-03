/*
# Page customizations table

## Purpose
Stores per-page visual customization for the Monarch Gaming app.
The admin App Customizer reads and writes this table; every page in the
live app reads it to apply backgrounds, colors, layout settings, and
video backgrounds chosen by the admin.

## 1. New table: page_customizations
- `id` text PRIMARY KEY — the page key (e.g. 'home', 'community', 'profile', 'auth', 'admin-login', etc.)
- `page_label` text — human-readable page name
- `background_type` text NOT NULL DEFAULT 'image' — image | solid | gradient | video
- `background_url` text — image URL or video URL (for video backgrounds)
- `background_color` text — solid color (when type=solid)
- `gradient_from` text — gradient start color
- `gradient_to` text — gradient end color
- `primary_color` text — primary accent override for this page
- `secondary_color` text — secondary accent override
- `text_color` text — text color override
- `card_style` text — rounded | sharp | pill (card corner style)
- `section_order` jsonb — ordered list of section keys (for reordering)
- `video_controls` boolean DEFAULT false — show controls on video background
- `video_muted` boolean DEFAULT true — mute video background
- `overlay_opacity` integer DEFAULT 40 — dark overlay over background (0-100)
- `updated_at` timestamptz DEFAULT now()

## 2. Security
- RLS enabled.
- Grant SELECT to anon + authenticated (all players see customizations live).
- Admin-only INSERT/UPDATE/DELETE via is_app_admin().
- No row carries sensitive data — these are public visual settings.
*/

CREATE TABLE IF NOT EXISTS page_customizations (
  id text PRIMARY KEY,
  page_label text NOT NULL,
  background_type text NOT NULL DEFAULT 'image',
  background_url text,
  background_color text DEFAULT '#080B10',
  gradient_from text DEFAULT '#0A0F1A',
  gradient_to text DEFAULT '#1A1A2E',
  primary_color text,
  secondary_color text,
  text_color text,
  card_style text DEFAULT 'rounded',
  section_order jsonb DEFAULT '[]'::jsonb,
  video_controls boolean NOT NULL DEFAULT false,
  video_muted boolean NOT NULL DEFAULT true,
  overlay_opacity integer NOT NULL DEFAULT 40,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE page_customizations ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON page_customizations TO anon, authenticated;

DROP POLICY IF EXISTS "shared_select_page_customizations" ON page_customizations;
CREATE POLICY "shared_select_page_customizations"
  ON page_customizations FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_page_customizations" ON page_customizations;
CREATE POLICY "admin_insert_page_customizations"
  ON page_customizations FOR INSERT
  TO authenticated WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_update_page_customizations" ON page_customizations;
CREATE POLICY "admin_update_page_customizations"
  ON page_customizations FOR UPDATE
  TO authenticated USING (is_app_admin()) WITH CHECK (is_app_admin());

DROP POLICY IF EXISTS "admin_delete_page_customizations" ON page_customizations;
CREATE POLICY "admin_delete_page_customizations"
  ON page_customizations FOR DELETE
  TO authenticated USING (is_app_admin());

-- Seed default rows for every page so the admin can edit any page immediately
INSERT INTO page_customizations (id, page_label) VALUES
  ('home', 'Home'),
  ('community', 'Community'),
  ('tournaments', 'Tournaments'),
  ('arena', 'Arena'),
  ('profile', 'Profile'),
  ('wallet', 'Wallet'),
  ('rewards', 'Rewards'),
  ('clan', 'Clan War Room'),
  ('team', 'My Team'),
  ('chats', 'Chats'),
  ('auth', 'Player Login'),
  ('admin-login', 'Admin Login'),
  ('join', 'Join Tournament')
ON CONFLICT (id) DO NOTHING;
