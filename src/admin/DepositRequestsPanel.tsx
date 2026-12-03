import { useCallback, useEffect, useState } from 'react';
import { Check, CircleAlert, Clock, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { DEPOSIT_METHOD_LABELS, type DepositRequest } from '@/lib/deposits';

type Props = {
  onNotice: (message: string) => void;
};

type RequestWithPlayer = DepositRequest & { player_name: string; game_tag: string | null };

export default function DepositRequestsPanel({ onNotice }: Props) {
  const [requests, setRequests] = useState<RequestWithPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [playerIdInput, setPlayerIdInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    const result = await supabase
      .from('deposit_requests')
      .select('id, user_id, currency, method, amount, status, requested_at, decided_at')
      .order('requested_at', { ascending: false })
      .limit(100);
    if (result.error || !result.data) { setLoading(false); onNotice('Could not load deposit requests.'); return; }
    const rows = result.data as DepositRequest[];
    const userIds = [...new Set(rows.map((row) => row.user_id))];
    const profiles = userIds.length === 0 ? { data: [] } : await supabase
      .from('player_profiles')
      .select('id, username, game_tag')
      .in('id', userIds);
    const profileById = new Map(((profiles.data ?? []) as Array<{ id: string; username: string | null; game_tag: string | null }>).map((profile) => [profile.id, profile]));
    setRequests(rows.map((row) => {
      const profile = profileById.get(row.user_id);
      return { ...row, player_name: profile?.game_tag || profile?.username || 'Unknown player', game_tag: profile?.game_tag ?? null };
    }));
    setLoading(false);
  }, [onNotice]);

  useEffect(() => {
    void loadRequests();
    const channel = supabase.channel('admin-deposit-requests')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deposit_requests' }, () => { void loadRequests(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadRequests]);

  const pending = requests.filter((request) => request.status === 'pending');
  const recent = requests.filter((request) => request.status !== 'pending').slice(0, 10);

  const approve = async (request: RequestWithPlayer) => {
    const typedId = playerIdInput.trim();
    if (!typedId) { onNotice('Enter the player ID to confirm.'); return; }
    setBusyId(request.id);
    const result = await supabase.rpc('approve_deposit_request', { p_request_id: request.id, p_player_id: typedId });
    setBusyId(null);
    const errMsg = result.error?.message ?? '';
    if (result.error || !result.data) { onNotice(errMsg.includes('does not match') ? 'That player ID does not match this request.' : errMsg || 'The deposit could not be approved.'); return; }
    setApprovingId(null);
    setPlayerIdInput('');
    onNotice(`Deposit for ${request.player_name} approved and credited.`);
    void loadRequests();
  };

  const reject = async (request: RequestWithPlayer) => {
    setBusyId(request.id);
    const result = await supabase.rpc('reject_deposit_request', { p_request_id: request.id });
    setBusyId(null);
    if (result.error || !result.data) { onNotice('The deposit request could not be rejected.'); return; }
    onNotice(`Deposit request from ${request.player_name} rejected.`);
    void loadRequests();
  };

  const amountLabel = (request: DepositRequest) => `${request.currency === 'USD' ? '$' : 'R'}${Number(request.amount).toLocaleString()}`;

  return <section className="admin-page-table dep-admin-section">
    <div className="page-table-header">
      <h3>Deposit Requests</h3>
      <span>{pending.length} awaiting approval</span>
    </div>

    {loading ? <div className="dep-admin-empty">Loading deposit requests…</div> : pending.length === 0 ? (
      <div className="empty-state"><CircleAlert size={28} /><p>No deposits waiting for approval.</p></div>
    ) : (
      <div className="dep-admin-list">
        {pending.map((request) => <article className="dep-admin-card" key={request.id}>
          <div className="dep-admin-card-head">
            <div>
              <b>{request.player_name}</b>
              <small>{request.game_tag ?? 'No game tag'} · {DEPOSIT_METHOD_LABELS[request.method]} · {request.currency}</small>
            </div>
            <strong className="dep-admin-amount">{amountLabel(request)}</strong>
          </div>
          <div className="dep-admin-card-meta"><Clock size={13} /> {new Date(request.requested_at).toLocaleString()}</div>

          {approvingId === request.id ? (
            <div className="dep-admin-confirm">
              <label>Enter the player&apos;s ID to confirm
                <input value={playerIdInput} onChange={(event) => setPlayerIdInput(event.target.value)} placeholder="Player ID" autoFocus />
              </label>
              <div className="dep-admin-actions">
                <button className="dep-admin-secondary" onClick={() => { setApprovingId(null); setPlayerIdInput(''); }}>Cancel</button>
                <button className="dep-admin-approve" disabled={busyId === request.id || !playerIdInput.trim()} onClick={() => void approve(request)}>
                  <Check size={15} /> {busyId === request.id ? 'Approving…' : 'Confirm Approve'}
                </button>
              </div>
            </div>
          ) : (
            <div className="dep-admin-actions">
              <button className="dep-admin-reject" disabled={busyId === request.id} onClick={() => void reject(request)}><X size={15} /> Reject</button>
              <button className="dep-admin-approve" disabled={busyId === request.id} onClick={() => { setApprovingId(request.id); setPlayerIdInput(''); }}><Check size={15} /> Approve Deposit</button>
            </div>
          )}
        </article>)}
      </div>
    )}

    {recent.length > 0 && <div className="dep-admin-recent">
      <h4>Recently decided</h4>
      {recent.map((request) => <div className="dep-admin-recent-row" key={request.id}>
        <span>{request.player_name}</span>
        <span>{amountLabel(request)}</span>
        <span className={`dep-admin-status ${request.status}`}>{request.status}</span>
      </div>)}
    </div>}
  </section>;
}
