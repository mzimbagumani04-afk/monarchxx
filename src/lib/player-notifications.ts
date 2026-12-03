import { supabase } from '@/lib/supabase';

export type NotificationCategory = 'tournaments' | 'rewards' | 'messages' | 'system';
export type NotificationAction = { type: 'invite' | 'join-request'; id: string };
export type NotificationItem = { id: string; category: NotificationCategory; title: string; description: string; createdAt: string; relatedId?: string; senderId?: string; unread: boolean; action?: NotificationAction };

export async function loadPlayerNotifications(id: string): Promise<NotificationItem[]> {
  const [readState, direct, requests, entries, posts, comments, wallet, playerNotifs, itemState] = await Promise.all([
    supabase.from('player_notification_read_state').select('last_read_at').eq('user_id', id).maybeSingle(),
    supabase.from('direct_messages').select('id, sender_id, body, created_at').eq('receiver_id', id).order('created_at', { ascending: false }).limit(50),
    supabase.from('friend_requests').select('id, status, created_at').eq('receiver_id', id).eq('status', 'pending').order('created_at', { ascending: false }).limit(50),
    supabase.from('player_tournament_entries').select('id, tournament_id, joined_at').eq('user_id', id).order('joined_at', { ascending: false }).limit(50),
    supabase.from('community_posts').select('id, body').eq('owner_id', id),
    supabase.from('community_comments').select('id, post_id, author_name, body, created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('wallet_transactions').select('id, title, description, occurred_at, created_at').order('created_at', { ascending: false }).limit(50),
    supabase.from('player_notifications').select('id, category, title, description, related_id, is_read, created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
    supabase.from('player_notification_item_state').select('item_key, is_read, is_dismissed').eq('user_id', id),
  ]);
  const readAt = readState.data?.last_read_at ?? '1970-01-01T00:00:00Z';
  const playerNotificationRows = (playerNotifs.data ?? []) as Array<{ id: string; category: string; title: string; description: string; related_id: string | null; is_read: boolean; created_at: string }>;
  const inviteIds = playerNotificationRows.map((row) => row.related_id?.startsWith('group-invite:') ? row.related_id.slice(13) : '').filter(Boolean);
  const requestIds = playerNotificationRows.map((row) => row.related_id?.startsWith('join-request:') ? row.related_id.slice(13) : '').filter(Boolean);
  const [groupInvites, joinRequests] = await Promise.all([
    inviteIds.length ? supabase.from('group_invites').select('id, status').in('id', inviteIds) : Promise.resolve({ data: [] as Array<{ id: string; status: string }> }),
    requestIds.length ? supabase.from('group_join_requests').select('id, status').in('id', requestIds) : Promise.resolve({ data: [] as Array<{ id: string; status: string }> }),
  ]);
  const pendingInviteIds = new Set((groupInvites.data ?? []).filter((row) => row.status === 'pending').map((row) => row.id));
  const pendingRequestIds = new Set((joinRequests.data ?? []).filter((row) => row.status === 'pending').map((row) => row.id));
  const postIds = new Set((posts.data ?? []).map((post) => post.id));
  const tournamentIds = [...new Set((entries.data ?? []).map((entry) => entry.tournament_id))];
  const tournaments = tournamentIds.length ? await supabase.from('homepage_tournaments').select('id, title').in('id', tournamentIds) : { data: [] };
  const titleById = Object.fromEntries((tournaments.data ?? []).map((tournament) => [tournament.id, tournament.title]));
  const next: NotificationItem[] = [
    ...((entries.data ?? []) as Array<{ id: string; tournament_id: string; joined_at: string }>).map((row) => ({ id: `tournament-${row.id}`, category: 'tournaments' as const, title: titleById[row.tournament_id] || 'Tournament registration', description: 'Your tournament registration was recorded.', createdAt: row.joined_at, relatedId: row.tournament_id, unread: Date.parse(row.joined_at) > Date.parse(readAt) })),
    ...((direct.data ?? []) as Array<{ id: string; sender_id: string; body: string; created_at: string }>).map((row) => ({ id: `message-${row.id}`, category: 'messages' as const, title: 'New direct message', description: row.body, createdAt: row.created_at, senderId: row.sender_id, unread: Date.parse(row.created_at) > Date.parse(readAt) })),
    ...((requests.data ?? []) as Array<{ id: string; created_at: string }>).map((row) => ({ id: `friend-${row.id}`, category: 'messages' as const, title: 'New friend request', description: 'A player wants to connect with you.', createdAt: row.created_at, unread: Date.parse(row.created_at) > Date.parse(readAt) })),
    ...((comments.data ?? []) as Array<{ id: string; post_id: string; author_name: string; body: string; created_at: string }>).filter((row) => postIds.has(row.post_id)).map((row) => ({ id: `comment-${row.id}`, category: 'messages' as const, title: `${row.author_name} commented on your post`, description: row.body, createdAt: row.created_at, relatedId: row.post_id, unread: Date.parse(row.created_at) > Date.parse(readAt) })),
    ...((wallet.data ?? []) as Array<{ id: string; title: string; description: string; occurred_at: string; created_at: string }>).map((row) => ({ id: `wallet-${row.id}`, category: 'rewards' as const, title: row.title, description: row.description, createdAt: row.created_at || row.occurred_at, unread: Date.parse(row.created_at || row.occurred_at) > Date.parse(readAt) })),
    ...playerNotificationRows.filter((row) => {
      if (row.related_id?.startsWith('group-invite:')) return pendingInviteIds.has(row.related_id.slice(13));
      if (row.related_id?.startsWith('join-request:')) return pendingRequestIds.has(row.related_id.slice(13));
      return true;
    }).map((row) => {
      const inviteId = row.related_id?.startsWith('group-invite:') ? row.related_id.slice(13) : null;
      const requestId = row.related_id?.startsWith('join-request:') ? row.related_id.slice(13) : null;
      return { id: `pn-${row.id}`, category: (row.category === 'tournaments' ? 'tournaments' : row.category === 'rewards' ? 'rewards' : row.category === 'messages' ? 'messages' : 'system') as NotificationCategory, title: row.title, description: row.description, createdAt: row.created_at, relatedId: row.related_id ?? undefined, unread: !row.is_read && Date.parse(row.created_at) > Date.parse(readAt), action: inviteId ? { type: 'invite' as const, id: inviteId } : requestId ? { type: 'join-request' as const, id: requestId } : undefined };
    }),
  ];
  const stateByKey = new Map(((itemState.data ?? []) as Array<{ item_key: string; is_read: boolean; is_dismissed: boolean }>).map((row) => [row.item_key, row]));
  return next
    .filter((item) => !stateByKey.get(item.id)?.is_dismissed)
    .map((item) => ({ ...item, unread: item.unread && !stateByKey.get(item.id)?.is_read }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function setNotificationItemState(userId: string, itemKey: string, action: 'read' | 'dismiss') {
  return supabase.from('player_notification_item_state').upsert(
    { user_id: userId, item_key: itemKey, is_read: true, is_dismissed: action === 'dismiss', updated_at: new Date().toISOString() },
    { onConflict: 'user_id,item_key' },
  );
}

export function subscribeToPlayerNotifications(userId: string, channelName: string, onChange: () => void) {
  const channel = supabase.channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages', filter: `receiver_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests', filter: `receiver_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_tournament_entries', filter: `user_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'community_comments' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'wallet_transactions' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_notifications', filter: `user_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_notification_read_state', filter: `user_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'player_notification_item_state', filter: `user_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_invites', filter: `invitee_id=eq.${userId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_join_requests' }, onChange)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}
