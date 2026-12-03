import { supabase } from '@/lib/supabase';
import { generateGroupCode, generateLeaderCode } from '@/lib/id-generator';

export async function ensureLeaderCode(userId: string): Promise<string | null> {
  const existing = await supabase.from('player_profiles').select('leader_code').eq('id', userId).maybeSingle();
  if (existing.data?.leader_code) return existing.data.leader_code as string;

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateLeaderCode();
    const taken = await supabase.from('player_profiles').select('id').eq('leader_code', code).maybeSingle();
    if (taken.data) continue;
    const result = await supabase.from('player_profiles').update({ leader_code: code }).eq('id', userId).select('leader_code').maybeSingle();
    if (result.data?.leader_code) return result.data.leader_code as string;
  }
  return null;
}

export async function generateUniqueClanCode(): Promise<string | null> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateGroupCode();
    const taken = await supabase.from('community_clans').select('id').eq('clan_code', code).maybeSingle();
    if (taken.data) continue;
    return code;
  }
  return null;
}

export async function generateUniqueTeamCode(): Promise<string | null> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateGroupCode();
    const taken = await supabase.from('community_teams').select('id').eq('team_code', code).maybeSingle();
    if (taken.data) continue;
    return code;
  }
  return null;
}
