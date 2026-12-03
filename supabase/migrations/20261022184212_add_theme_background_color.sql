/*
# Add solid theme background color

1. Table Update
- Adds `background_color` to `homepage_theme_settings` for the solid-color background option.
- Defaults to the existing dark navy tone so current themes keep their appearance.

2. Security
- Keeps the existing table grants, RLS, and policies unchanged.
*/

ALTER TABLE public.homepage_theme_settings
ADD COLUMN IF NOT EXISTS background_color text NOT NULL DEFAULT '#080B10';
