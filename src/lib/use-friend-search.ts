import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type FriendSummary = { id: string; username: string };

export function useFriendSearch(query: string, debounceMs = 200) {
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    const loadFriends = async () => {
      const userId = (await supabase.auth.getSession()).data.session?.user.id;
      if (!userId) { if (mounted) setFriends([]); return; }
      setLoading(true);
      const result = await supabase.from('friend_requests')
        .select('sender_id, receiver_id')
        .eq('status', 'accepted')
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
      if (!mounted) return;
      const ids = [...new Set((result.data ?? []).map((row: { sender_id: string; receiver_id: string }) => row.sender_id === userId ? row.receiver_id : row.sender_id))];
      if (ids.length === 0) { setFriends([]); setLoading(false); return; }
      const profiles = await supabase.from('player_profiles_public').select('id, username').in('id', ids).order('username');
      if (!mounted) return;
      setFriends((profiles.data ?? []) as FriendSummary[]);
      setLoading(false);
    };
    void loadFriends();
    return () => { mounted = false; };
  }, []);

  const trimmed = query.trim().toLowerCase();
  const suggestions = useMemo(() => {
    if (!trimmed) return [];
    return friends.filter((friend) => friend.username.toLowerCase().includes(trimmed));
  }, [friends, trimmed]);

  return { suggestions, loading, hasFriends: friends.length > 0 };
}
