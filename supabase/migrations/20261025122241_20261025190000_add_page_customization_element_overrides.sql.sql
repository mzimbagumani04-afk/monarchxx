/*
# Add element_overrides to page_customizations

## Purpose
Lets the admin App Customizer store per-element overrides for any
movable UI element (nav bars, logos, icons, buttons, headings, etc.)
on each page. Each override can carry a reposition offset, edited text
content, and full font styling. The live app reads these overrides and
applies them to matching elements, so published moves/text/font changes
appear identically in the player app.

## 1. Modified table: page_customizations
- `element_overrides` jsonb NOT NULL DEFAULT '{}'::jsonb
  - JSON object keyed by element id (e.g. "home:welcome-banner",
    "community:nav", "tournaments:cta-button").
  - Each value is an object with optional fields:
    - `x` (number), `y` (number): pixel offset from the element's
      natural position, used to translate the element freely.
    - `text` (string): replacement text content for text-bearing
      elements (headings, buttons, labels).
    - `fontFamily` (string): CSS font-family value.
    - `fontSize` (number): font size in px.
    - `fontWeight` (string|number): CSS font-weight.
    - `color` (string): text color (any CSS color).
    - `letterSpacing` (string): CSS letter-spacing value (e.g. "1px").
    - `lineHeight` (string): CSS line-height value (e.g. "1.5").

## 2. Security
- No new tables. Existing admin-only INSERT/UPDATE/DELETE policies on
  page_customizations already cover the new column.
- Existing shared SELECT policy already covers it for players.
- No RLS or grant changes needed.

## 3. Notes
- Backwards compatible: default '{}' means no overrides, so existing
  rows and any client not aware of the column behave exactly as before.
- No data is lost — the column is purely additive.
*/

ALTER TABLE page_customizations
  ADD COLUMN IF NOT EXISTS element_overrides jsonb NOT NULL DEFAULT '{}'::jsonb;
