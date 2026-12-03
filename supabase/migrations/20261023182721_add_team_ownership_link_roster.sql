/*
# Add team ownership and link roster members to specific teams

1. Modified Tables
- `community_teams` gains `owner_id` (uuid, references auth.users) to track who created the team.
  A UNIQUE constraint on `owner_id` enforces 1 team per player.
- `strike_squad_members` gains `team_id` (uuid, references community_teams) to link roster members to a specific team.
  Cascade delete removes roster members when their team is deleted (leave/disband).

2. Data Cleanup
- Deletes all dummy seed data from `community_teams` (Strike Squad Alpha, PUBG Predators) and `strike_squad_members` (Phoenix, Viper, Reaper, Ghost).
- These were shared sample rows with no real owner; they are removed so only real player-created teams appear.

3. Security
- `community_teams` write policies updated to enforce ownership: only the team owner can insert/update/delete their team.
  SELECT remains public (community teams are visible to all in the community page).
- `strike_squad_members` policies updated to scope by team ownership: a user can only manage roster members for teams they own.
  SELECT allows viewing roster for teams owned by the user or with null owner_id (legacy rows, if any).
- Grants adjusted to authenticated for write operations.

4. Important Notes
- The unique constraint on owner_id ensures a player can only create 1 team.
- strike_squad_members cascade delete when their parent team is deleted (leave/disband).
- Existing community_teams rows without owner_id are deleted as part of the data cleanup.
*/

-- Add owner_id to community_teams
ALTER TABLE public.community_teams ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Enforce 1 team per player
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'community_teams_owner_id_key') THEN
    ALTER TABLE public.community_teams ADD CONSTRAINT community_teams_owner_id_key UNIQUE (owner_id);
  END IF;
END $$;

-- Add team_id to strike_squad_members
ALTER TABLE public.strike_squad_members ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES public.community_teams(id) ON DELETE CASCADE;

-- Delete all dummy seed data
DELETE FROM public.strike_squad_members;
DELETE FROM public.community_teams;

-- Update community_teams write policies for ownership
DROP POLICY IF EXISTS "public_insert_community_teams" ON public.community_teams;
DROP POLICY IF EXISTS "public_update_community_teams" ON public.community_teams;
DROP POLICY IF EXISTS "public_delete_community_teams" ON public.community_teams;

CREATE POLICY "insert_own_community_team" ON public.community_teams
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "update_own_community_team" ON public.community_teams
  FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "delete_own_community_team" ON public.community_teams
  FOR DELETE TO authenticated
  USING (auth.uid() = owner_id);

-- Update strike_squad_members policies to scope by team ownership
DROP POLICY IF EXISTS "public_read_strike_squad_members" ON public.strike_squad_members;
DROP POLICY IF EXISTS "public_insert_strike_squad_members" ON public.strike_squad_members;
DROP POLICY IF EXISTS "public_update_strike_squad_members" ON public.strike_squad_members;
DROP POLICY IF EXISTS "public_delete_strike_squad_members" ON public.strike_squad_members;

CREATE POLICY "read_own_team_members" ON public.strike_squad_members
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = strike_squad_members.team_id AND (t.owner_id = auth.uid() OR t.owner_id IS NULL))
  );

CREATE POLICY "insert_own_team_members" ON public.strike_squad_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = strike_squad_members.team_id AND t.owner_id = auth.uid())
  );

CREATE POLICY "update_own_team_members" ON public.strike_squad_members
  FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = strike_squad_members.team_id AND t.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = strike_squad_members.team_id AND t.owner_id = auth.uid())
  );

CREATE POLICY "delete_own_team_members" ON public.strike_squad_members
  FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_teams t WHERE t.id = strike_squad_members.team_id AND t.owner_id = auth.uid())
  );

-- Grant write to authenticated
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_teams TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.strike_squad_members TO authenticated;
