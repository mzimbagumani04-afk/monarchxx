/*
# Add App Customizer homepage controls

1. Modified Table
- `homepage_theme_settings.prize_pool` stores the editable public prize pool amount.
- `homepage_theme_settings.banner_url` stores the editable tournament banner image.
- `homepage_theme_settings.banner_title` stores the banner heading.
- `homepage_theme_settings.banner_subtitle` stores the banner subtitle.
- `homepage_theme_settings.banner_overlay_enabled` controls text overlay visibility.
- `homepage_theme_settings.color_saturation` stores the primary color saturation preview value.
- `homepage_theme_settings.display_mode` stores dark or light mode.
- `homepage_theme_settings.font_family` stores the selected display font.
- `homepage_theme_settings.button_style` stores pill, rounded, or sharp buttons.
2. Compatibility
- Existing theme values remain unchanged and new controls receive safe defaults.
3. Security
- Existing shared RLS policies and grants continue to protect the singleton theme row.
4. Important Notes
- The no-auth owner workspace uses the shared global row so saved changes can be read by the public app.
*/

ALTER TABLE public.homepage_theme_settings
  ADD COLUMN IF NOT EXISTS prize_pool integer NOT NULL DEFAULT 250000,
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS banner_title text NOT NULL DEFAULT 'SEASON 3 PRIZE POOL',
  ADD COLUMN IF NOT EXISTS banner_subtitle text NOT NULL DEFAULT 'Monarch Invitational • Johannesburg',
  ADD COLUMN IF NOT EXISTS banner_overlay_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS color_saturation integer NOT NULL DEFAULT 75,
  ADD COLUMN IF NOT EXISTS display_mode text NOT NULL DEFAULT 'dark',
  ADD COLUMN IF NOT EXISTS font_family text NOT NULL DEFAULT 'Orbitron',
  ADD COLUMN IF NOT EXISTS button_style text NOT NULL DEFAULT 'pill';