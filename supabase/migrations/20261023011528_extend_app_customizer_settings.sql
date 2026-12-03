/*
# Extend App Customizer settings

1. Modified Table
- `homepage_theme_settings.logo_url` stores the optional public logo image.
- `homepage_theme_settings.nav_items` stores visible bottom-navigation tabs, order, and icon choices as JSON.
2. Compatibility
- Existing theme rows keep their current appearance values.
- New columns use safe defaults so the public app remains usable immediately.
3. Security
- Existing row-level security and grants on `homepage_theme_settings` remain in effect.
4. Important Notes
- The singleton `global` row remains the source of truth for public appearance settings.
- Navigation configuration is intentionally shared for the no-auth owner workspace.
*/

ALTER TABLE public.homepage_theme_settings
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS nav_items jsonb NOT NULL DEFAULT '[{"key":"home","label":"Home","icon":"home","visible":true},{"key":"tournaments","label":"Tournaments","icon":"trophy","visible":true},{"key":"community","label":"Community","icon":"users","visible":true},{"key":"rewards","label":"Rewards","icon":"gift","visible":true},{"key":"wallet","label":"Wallet","icon":"wallet","visible":true},{"key":"profile","label":"Profile","icon":"user","visible":true}]'::jsonb;