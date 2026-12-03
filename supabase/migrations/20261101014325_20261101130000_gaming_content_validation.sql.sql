/*
# Gaming-content validation for community posts

1. New Functions
- `validate_gaming_content(p_body text)` — SECURITY DEFINER function that
  checks whether a post body contains gaming-related keywords. Returns
  a JSON object with `valid` (boolean) and `reason` (text).
- `enforce_gaming_content()` — BEFORE INSERT trigger function that calls
  the validation and raises an exception if the post is not gaming-related.

2. Trigger
- `enforce_gaming_content_trigger` — BEFORE INSERT on community_posts.
  Rejects posts whose body does not contain at least one gaming-related keyword.

3. Security
- Both functions are SECURITY DEFINER.
- `validate_gaming_content` is callable by authenticated users so the
  frontend can pre-check content before submitting.
- The trigger enforces validation at the database level.

4. Important Notes
- The keyword list is intentionally broad to avoid false rejections.
- It includes game names, gaming terms, tournament terms, platform terms,
  and general gaming culture terms.
*/

CREATE OR REPLACE FUNCTION validate_gaming_content(p_body text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  lower_body text;
  gaming_keywords text[] := ARRAY[
    'game', 'gaming', 'play', 'player', 'codm', 'cod', 'call of duty', 'pubg', 'pubg mobile',
    'free fire', 'delta force', 'warzone', 'valorant', 'fortnite', 'apex', 'csgo', 'cs2',
    'minecraft', 'roblox', 'fifa', 'madden', 'nba', 'fc24', 'fc25', 'ea fc',
    'tournament', 'match', 'lobby', 'rank', 'ranking', 'leaderboard', 'bracket',
    'clan', 'squad', 'team', 'guild', 'crew', 'solo', 'duo', 'trio', 'quad',
    'kill', 'headshot', 'assist', 'win', 'won', 'loss', 'defeat', 'victory',
    'championship', 'prize', 'entry fee', 'br', 'battle royale', 'multiplayer',
    'clip', 'highlight', 'screenshot', 'montage', 'gameplay', 'stream', 'streamer',
    'pro', 'noob', 'gg', 'ez', 'clutch', 'ace', 'mvp', 'carry', 'buff', 'nerf',
    'patch', 'update', 'meta', 'loadout', 'skin', 'battle pass', 'season',
    'controller', 'mobile', 'pc', 'console', 'emulator', 'bluestacks', 'gameloop',
    'avatar', 'profile', 'level', 'tier', 'xp', 'experience', 'upgrade',
    'monarch', 'arena', 'war room', 'elite', 'soldier', 'strike', 'sword',
    'crown', 'king', 'queen', 'royal', 'reign', 'throne', 'empire',
    'snipe', 'rush', 'push', 'rotate', 'zone', 'circle', 'drop', 'loot',
    'gun', 'weapon', 'ar', 'smg', 'sniper', 'shotgun', 'pistol', 'knife',
    'round', 'map', 'mode', 'ranked', 'casual', 'custom', 'scrim', 'practice',
    'victory royale', 'chicken dinner', 'booyah', 'dub',
    'fps', 'ping', 'lag', 'smurf', 'camp', 'spawn', 'respawn', 'revive',
    'tactical', 'strategy', 'comp', 'composition', 'main', 'role',
    'chat', 'community', 'post', 'share', 'upload', 'video', 'reel',
    'friend', 'invite', 'join', 'request', 'challenge', 'bet', 'wager',
    'wallet', 'deposit', 'withdraw', 'earn', 'reward', 'ticket', 'claim',
    'live', 'streaming', 'broadcast', 'watch', 'spectate', 'cast',
    'soccer', 'football', 'boxing', 'fight', 'racing', 'tekken', 'mortal kombat',
    'street fighter', 'fights', 'combat', 'shooter', 'battle', 'war'
  ];
  keyword_found boolean := false;
  keyword text;
BEGIN
  IF p_body IS NULL OR btrim(p_body) = '' THEN
    RETURN json_build_object('valid', false, 'reason', 'Post cannot be empty.');
  END IF;

  lower_body := lower(p_body);

  FOREACH keyword IN ARRAY gaming_keywords LOOP
    IF lower_body LIKE '%' || keyword || '%' THEN
      keyword_found := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT keyword_found THEN
    RETURN json_build_object(
      'valid', false,
      'reason', 'Only gaming-related content is allowed. Please mention a game, tournament, clan, or gaming topic.'
    );
  END IF;

  RETURN json_build_object('valid', true, 'reason', null);
END;
$$;

REVOKE EXECUTE ON FUNCTION validate_gaming_content(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION validate_gaming_content(text) TO authenticated;

CREATE OR REPLACE FUNCTION enforce_gaming_content()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result json;
BEGIN
  result := validate_gaming_content(NEW.body);
  IF NOT (result->>'valid')::boolean THEN
    RAISE EXCEPTION '%', result->>'reason';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION enforce_gaming_content() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS enforce_gaming_content_trigger ON community_posts;
CREATE TRIGGER enforce_gaming_content_trigger
  BEFORE INSERT ON community_posts
  FOR EACH ROW
  EXECUTE FUNCTION enforce_gaming_content();
