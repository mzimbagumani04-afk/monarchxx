import { Check, Lock, Pencil, Radio, Trash2, Trophy, Unlock, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { AdminTournament } from './types';
import { formatMoney } from './currency';
import EditTournamentPage from './EditTournamentPage';

type Props = {
  tournaments: AdminTournament[];
  usdRate: number | null;
  endTournament: (tournament: AdminTournament) => void;
  wipeTournament: (tournament: AdminTournament) => void;
  saveTournament: (tournament: AdminTournament, values: TournamentEditValues) => Promise<boolean>;
  makeLive: (tournament: AdminTournament) => void;
  liveCount: number;
  setApproval: (tournament: AdminTournament, status: 'approved' | 'rejected') => void;
  deleteTournament: (tournament: AdminTournament) => void;
  toggleRegistration: (tournament: AdminTournament) => void;
};

type TournamentEditValues = {
  entry_fee: number;
  prize_first: number;
  prize_second: number;
  prize_third: number;
  tournament_type: 'solo' | 'team';
  team_count: number;
  registration_closes_at: string | null;
  room_link_a: string;
  room_link_b: string;
  room_link_c: string;
  room_link_d: string;
  room_link_e: string;
  game?: string | null;
  background_image_url: string;
  background_video_url: string;
};

type Entrant = { user_id: string; joined_at: string; username: string; player_id: string; kind: 'solo' | 'clan' | 'team' };

const approvalLabel = (status: AdminTournament['approval_status']) => status === 'pending' ? 'Awaiting approval' : status === 'rejected' ? 'Rejected' : 'Approved';

const statusClass = (status: string) => status === 'Live' ? 'live' : status === 'Completed' ? 'green' : 'scheduled';

export default function TournamentsPage({ tournaments, usdRate, endTournament, wipeTournament, saveTournament, makeLive, liveCount, setApproval, deleteTournament, toggleRegistration }: Props) {
  const [editing, setEditing] = useState<AdminTournament | null>(null);
  const [entrantsFor, setEntrantsFor] = useState<AdminTournament | null>(null);
  const [entrants, setEntrants] = useState<Entrant[]>([]);
  const [entrantsLoading, setEntrantsLoading] = useState(false);
  const [entrantsError, setEntrantsError] = useState('');

  const openEdit = (tournament: AdminTournament) => setEditing(tournament);

  const openEntrants = async (tournament: AdminTournament) => {
    setEntrantsFor(tournament);
    setEntrants([]);
    setEntrantsError('');
    setEntrantsLoading(true);
    const entriesResult = await supabase
      .from('player_tournament_entries')
      .select('user_id, joined_at')
      .eq('tournament_id', tournament.id)
      .order('joined_at', { ascending: false });
    if (entriesResult.error) {
      setEntrantsLoading(false);
      setEntrantsError('The registered players could not be loaded. Please try again.');
      return;
    }
    const rows = (entriesResult.data ?? []) as Array<{ user_id: string; joined_at: string }>;
    const groupResult = await supabase
      .from('group_tournament_entries')
      .select('group_type, group_id, leader_id, created_at')
      .eq('tournament_id', tournament.id)
      .order('created_at', { ascending: false });
    const groupRows = groupResult.error ? [] : (groupResult.data ?? []) as Array<{ group_type: 'clan' | 'team'; group_id: string; leader_id: string; created_at: string }>;
    const groupNameById = new Map<string, string>();
    if (groupRows.length > 0) {
      const clanIds = groupRows.filter((row) => row.group_type === 'clan').map((row) => row.group_id);
      const teamIds = groupRows.filter((row) => row.group_type === 'team').map((row) => row.group_id);
      const [clansRes, teamsRes] = await Promise.all([
        clanIds.length > 0 ? supabase.from('community_clans').select('id, name').in('id', clanIds) : Promise.resolve({ data: [], error: null }),
        teamIds.length > 0 ? supabase.from('community_teams').select('id, name').in('id', teamIds) : Promise.resolve({ data: [], error: null }),
      ]);
      for (const clan of ((clansRes.data ?? []) as Array<{ id: string; name: string }>)) groupNameById.set(clan.id, clan.name);
      for (const team of ((teamsRes.data ?? []) as Array<{ id: string; name: string }>)) groupNameById.set(team.id, team.name);
    }
    const nameLookups = new Set(rows.map((row) => row.user_id).concat(groupRows.map((row) => row.leader_id)));
    if (rows.length === 0 && groupRows.length === 0) {
      setEntrantsLoading(false);
      return;
    }
    const profilesResult = await supabase
      .from('player_profiles')
      .select('id, username, player_id')
      .in('id', Array.from(nameLookups));
    const nameById = new Map<string, { username: string; player_id: string }>(
      ((profilesResult.data ?? []) as Array<{ id: string; username: string; player_id: string }>).map((p) => [p.id, { username: p.username, player_id: p.player_id }]),
    );
    const soloEntrants: Entrant[] = rows.map((row) => ({
      user_id: row.user_id,
      joined_at: row.joined_at,
      username: nameById.get(row.user_id)?.username ?? 'Unknown player',
      player_id: nameById.get(row.user_id)?.player_id ?? '',
      kind: 'solo' as const,
    }));
    const groupEntrants: Entrant[] = groupRows.map((row) => ({
      user_id: row.leader_id,
      joined_at: row.created_at,
      username: groupNameById.get(row.group_id) ?? 'Unknown group',
      player_id: nameById.get(row.leader_id)?.player_id ?? '',
      kind: row.group_type,
    }));
    setEntrants([...soloEntrants, ...groupEntrants]);
    setEntrantsLoading(false);
  };

  return <div className="admin-page-table">
    <div className="page-table-header"><h3>Tournament Management</h3><span>{tournaments.length} tournaments</span></div>
    {tournaments.length === 0 ? <div className="empty-state"><Trophy size={28} /><p>No tournaments created yet.</p></div> : (
    <div className="admin-table-wrap">
      <table>
        <thead><tr><th>Tournament</th><th>Mode</th><th>Registered</th><th>Entry Fee</th><th>Prize (1st)</th><th>Approval</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {tournaments.map((t) => <tr key={t.id}>
            <td><div className="table-game"><span className="table-game-icon"><Trophy size={16} /></span><div><b>{t.title}</b><small>{t.id}</small></div></div></td>
            <td>{t.mode}</td>
            <td><button className="registered-count-button" title="View registered players" onClick={() => void openEntrants(t)}><Users size={13} /> {t.registered_count}</button></td>
            <td className="table-prize">{formatMoney(Number(t.entry_fee), 'ZAR', usdRate)}<br />{formatMoney(Number(t.entry_fee), 'USD', usdRate)}</td>
            <td className="table-prize">{formatMoney(Number(t.prize_first), 'ZAR', usdRate)}<br />{formatMoney(Number(t.prize_first), 'USD', usdRate)}</td>
            <td><span className={`status-pill ${t.approval_status === 'approved' ? 'green' : t.approval_status === 'rejected' ? 'red' : 'scheduled'}`}>{approvalLabel(t.approval_status)}</span>{t.created_by && t.approval_status !== 'approved' && <small className="table-muted">Sub-admin</small>}</td>
            <td><span className={`status-pill ${statusClass(t.status)}`}>{t.status}</span></td>
            <td><div className="row-actions">
              <button title="Edit Tournament" onClick={() => openEdit(t)}><Pencil size={13} /> Edit</button>
              {t.approval_status === 'pending' && <>
                <button title="Approve Tournament" onClick={() => setApproval(t, 'approved')}><Check size={13} /> Approve</button>
                <button title="Reject Tournament" onClick={() => setApproval(t, 'rejected')}><X size={13} /> Reject</button>
              </>}
              {t.is_live ? <span className="status-pill live" title="Currently live"><Radio size={11} /> LIVE</span> : <button title="Make Live" disabled={liveCount >= 10 || t.approval_status !== 'approved'} onClick={() => makeLive(t)}><Radio size={13} /> Make Live</button>}
              <button title="End Tournament" disabled={t.status === 'Completed'} onClick={() => endTournament(t)}><Check size={13} /> End</button>
              <button title="Wipe Stats" onClick={() => wipeTournament(t)}><Trash2 size={13} /> Wipe</button>
              <button title={t.entries_closed ? 'Open Registration' : 'Close Registration'} className={t.entries_closed ? '' : 'danger-sm'} onClick={() => toggleRegistration(t)}>{t.entries_closed ? <><Unlock size={13} /> Open</> : <><Lock size={13} /> Close</>}</button>
              <button className="danger-sm" title="Delete Tournament" onClick={() => deleteTournament(t)}><Trash2 size={13} /> Delete</button>
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>)}
    {editing && <EditTournamentPage tournament={editing} usdRate={usdRate} onCancel={() => setEditing(null)} onSave={(values) => saveTournament(editing, values)} />}
    {entrantsFor && <div className="entrants-backdrop" onClick={() => setEntrantsFor(null)}>
      <div className="entrants-modal" onClick={(event) => event.stopPropagation()}>
        <button className="entrants-close" onClick={() => setEntrantsFor(null)} aria-label="Close"><X size={18} /></button>
        <div className="entrants-head">
          <span className="entrants-icon"><Users size={20} /></span>
          <div>
            <h3>Registered Players</h3>
            <p>{entrantsFor.title}</p>
          </div>
        </div>
        {entrantsLoading && <p className="entrants-status">Loading players…</p>}
        {entrantsError && <p className="entrants-status entrants-error" role="alert">{entrantsError}</p>}
        {!entrantsLoading && !entrantsError && entrants.length === 0 && <p className="entrants-status">No players have registered for this tournament yet.</p>}
        {!entrantsLoading && !entrantsError && entrants.length > 0 && <ul className="entrants-list">
          {entrants.map((entrant, index) => <li key={entrant.user_id}>
            <span className="entrant-pos">#{index + 1}</span>
            <span className="entrant-name"><b>{entrant.username}</b>{entrant.kind !== 'solo' && <small>{entrant.kind === 'clan' ? 'Clan entry' : 'Team entry'} • Leader: {entrant.player_id || '—'}</small>}{entrant.kind === 'solo' && entrant.player_id && <small>Player ID: {entrant.player_id}</small>}</span>
            <small className="entrant-date">{new Date(entrant.joined_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</small><button
  className="entrants-remove"
  style={{ background: '#ef4444', color: 'white', border: 'none', padding: '4px 10px', borderRadius: '6px', cursor: 'pointer', marginLeft: '8px' }}
  onClick={async () => {
    if (!confirm(`Remove ${entrant.username} from this tournament? The entry fee will be refunded.`)) return;
    const { data, error } = await supabase.rpc('remove_player_from_tournament', {
      p_tournament_id: entrantsFor.id,
      p_player_id: entrant.user_id
    });
    if (error) { alert(error.message); return; }
    const result = data as { success?: boolean; message?: string } | null;
    if (result && result.success === false) { alert(result.message ?? 'The player could not be removed.'); return; }
    alert(result?.message ?? 'Player removed and refunded.');
    setEntrants((prev) => prev.filter((e) => e.user_id !== entrant.user_id || e.kind !== entrant.kind));
  }}
>
  Remove
</button>
          </li>)}
        </ul>}
        <button className="entrants-done" onClick={() => setEntrantsFor(null)}>Done</button>
      </div>
    </div>}
  </div>;
}
