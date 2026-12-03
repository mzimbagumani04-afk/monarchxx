/*
# Add clan ownership and link war room tables to specific clans

1. Modified Tables
- `community_clans` gains `owner_id` (uuid, references auth.users) to track who created the clan.
  A UNIQUE constraint on `owner_id` enforces 1 clan per player.
- `clan_members` gains `clan_id` (uuid, references community_clans) to link members to a specific clan.
- `clan_wars` gains `clan_id` (uuid, references community_clans) to link wars to a specific clan.

2. Security
- `community_clans` owner_id column: only authenticated users can insert/update their own clan.
  Existing anon policies remain for read access (community clans are publicly visible).
  INSERT/UPDATE/DELETE policies updated to enforce ownership via auth.uid() = owner_id.
- `clan_members` and `clan_wars` policies updated to scope by clan ownership:
  a user can only manage members/wars for clans they own.
- Grants adjusted to authenticated only for write operations.

3. Important Notes
- All existing rows get clan_id = NULL; they will be invisible to the new owner-scoped queries.
  Old seed data is not migrated since it was shared sample data.
- The unique constraint on owner_id ensures a player can only create 1 clan.
- clan_members and clan_wars cascade delete when their parent clan is deleted (disband).
*/

-- Add owner_id to community_clans
ALTER TABLE public.community_clans ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- Enforce 1 clan per player: only one row per owner_id
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'community_clans_owner_id_key') THEN
    ALTER TABLE public.community_clans ADD CONSTRAINT community_clans_owner_id_key UNIQUE (owner_id);
  END IF;
END $$;

-- Add clan_id to clan_members
ALTER TABLE public.clan_members ADD COLUMN IF NOT EXISTS clan_id uuid REFERENCES public.community_clans(id) ON DELETE CASCADE;

-- Add clan_id to clan_wars
ALTER TABLE public.clan_wars ADD COLUMN IF NOT EXISTS clan_id uuid REFERENCES public.community_clans(id) ON DELETE CASCADE;

-- Update community_clans policies for ownership
-- Keep public SELECT (community clans are visible to all)
DROP POLICY IF EXISTS "public_read_clan_members" ON public.clan_members;
DROP POLICY IF EXISTS "public_insert_clan_members" ON public.clan_members;
DROP POLICY IF EXISTS "public_update_clan_members" ON public.clan_members;
DROP POLICY IF EXISTS "public_delete_clan_members" ON public.clan_members;

-- clan_members: owner-scoped through community_clans
CREATE POLICY "read_own_clan_members" ON public.clan_members
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_members.clan_id AND (c.owner_id = auth.uid() OR c.owner_id IS NULL))
  );

CREATE POLICY "insert_own_clan_members" ON public.clan_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_members.clan_id AND c.owner_id = auth.uid())
  );

CREATE POLICY "update_own_clan_members" ON public.clan_members
  FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_members.clan_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_members.clan_id AND c.owner_id = auth.uid())
  );

CREATE POLICY "delete_own_clan_members" ON public.clan_members
  FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_members.clan_id AND c.owner_id = auth.uid())
  );

-- clan_wars: owner-scoped through community_clans
DROP POLICY IF EXISTS "public_read_clan_wars" ON public.clan_wars;
DROP POLICY IF EXISTS "public_insert_clan_wars" ON public.clan_wars;
DROP POLICY IF EXISTS "public_update_clan_wars" ON public.clan_wars;
DROP POLICY IF EXISTS "public_delete_clan_wars" ON public.clan_wars;

CREATE POLICY "read_own_clan_wars" ON public.clan_wars
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_wars.clan_id AND (c.owner_id = auth.uid() OR c.owner_id IS NULL))
  );

CREATE POLICY "insert_own_clan_wars" ON public.clan_wars
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_wars.clan_id AND c.owner_id = auth.uid())
  );

CREATE POLICY "update_own_clan_wars" ON public.clan_wars
  FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_wars.clan_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_wars.clan_id AND c.owner_id = auth.uid())
  );

CREATE POLICY "delete_own_clan_wars" ON public.clan_wars
  FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.community_clans c WHERE c.id = clan_wars.clan_id AND c.owner_id = auth.uid())
  );

-- Update community_clans write policies to enforce ownership
DROP POLICY IF EXISTS "public_insert_community_clans" ON public.community_clans;
DROP POLICY IF EXISTS "public_update_community_clans" ON public.community_clans;
DROP POLICY IF EXISTS "public_delete_community_clans" ON public.community_clans;

CREATE POLICY "insert_own_community_clan" ON public.community_clans
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "update_own_community_clan" ON public.community_clans
  FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "delete_own_community_clan" ON public.community_clans
  FOR DELETE TO authenticated
  USING (auth.uid() = owner_id);

-- Grant write on community_clans to authenticated only
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_clans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clan_wars TO authenticated;
