import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Eye, Loader2, Trash2, UserPlus, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import SubAdminCreateForm from '@/admin/SubAdminCreateForm';
import SubAdminDetailsModal from '@/admin/SubAdminDetailsModal';
import type { Credentials, SubAdminRow } from '@/admin/sub-admin-types';
import './sub-admins.css';

type Viewing = { user_id: string; username: string } | null;

const DELETE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-sub-admin`;

export default function SubAdminsPage() {
  const [rows, setRows] = useState<SubAdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [creating, setCreating] = useState(false);
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [viewing, setViewing] = useState<Viewing>(null);
  const [pendingDelete, setPendingDelete] = useState<SubAdminRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRows = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('sub_admins')
      .select('user_id, username, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      setLoadError('The sub-admin list could not be loaded.');
    } else {
      setLoadError('');
      setRows((data ?? []) as SubAdminRow[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const handleCreated = (created: Credentials) => {
    setCreating(false);
    setCredentials(created);
    void loadRows();
  };

  const closeDelete = () => {
    if (deleting) return;
    setPendingDelete(null);
    setDeleteError('');
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { setDeleteError('Your session has expired. Sign in again.'); return; }
      const response = await fetch(DELETE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: pendingDelete.user_id }),
      });
      const payload = (await response.json().catch(() => null)) as { success?: unknown; error?: unknown } | null;
      if (!response.ok || payload?.success !== true) {
        setDeleteError(typeof payload?.error === 'string' ? payload.error : 'The sub-admin could not be deleted.');
        return;
      }
      const removedName = pendingDelete.username;
      setRows((current) => current.filter((row) => row.user_id !== pendingDelete.user_id));
      setPendingDelete(null);
      setNotice(`${removedName} has been deleted. They can no longer sign in.`);
      void loadRows();
    } catch {
      setDeleteError('The sub-admin could not be deleted. Check your connection and try again.');
    } finally {
      setDeleting(false);
    }
  };

  return <div className="sub-admins-page">
    <div className="sub-admins-head">
      <div>
        <h2>Sub-Admins</h2>
        <p>Create sub-admin accounts and review the details you recorded for each one.</p>
      </div>
      <button type="button" className="sub-admins-primary" onClick={() => setCreating(true)}>
        <UserPlus size={16} /> Create sub-admin
      </button>
    </div>

    {credentials && <section className="sub-admins-credentials" aria-live="polite">
      <div className="sub-admins-head">
        <h3>Sub-admin created</h3>
        <button type="button" className="sub-admins-icon-button" onClick={() => setCredentials(null)} aria-label="Dismiss credentials"><X size={18} /></button>
      </div>
      <p>Share these login details now. The password is shown only once.</p>
      <div className="sub-admins-credential-row"><span>Username</span><strong>{credentials.username}</strong></div>
      <div className="sub-admins-credential-row"><span>Password</span><strong>{credentials.password}</strong></div>
    </section>}

    {loadError && <p className="sub-admins-error" role="alert">{loadError}</p>}

    {notice && <p className="sub-admins-notice" role="status">{notice}</p>}

    <section className="sub-admins-list" aria-label="Sub-admin accounts">
      {loading && <p className="sub-admins-empty">Loading sub-admins…</p>}
      {!loading && !loadError && rows.length === 0 && <p className="sub-admins-empty">No sub-admins yet. Create the first one to get started.</p>}
      {rows.map((row) => <div key={row.user_id} className="sub-admins-row">
        <div>
          <strong>{row.username}</strong>
          <small>Created {new Date(row.created_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</small>
        </div>
        <div className="sub-admins-row-actions">
          <button type="button" className="sub-admins-secondary" onClick={() => setViewing({ user_id: row.user_id, username: row.username })}>
            <Eye size={16} /> View details
          </button>
          <button type="button" className="sub-admins-danger" onClick={() => { setDeleteError(''); setPendingDelete(row); }}>
            <Trash2 size={16} /> Delete Sub-Admin
          </button>
        </div>
      </div>)}
    </section>

    {creating && <div className="sub-admins-modal-backdrop" role="presentation" onClick={() => setCreating(false)}>
      <div className="sub-admins-modal" role="dialog" aria-modal="true" aria-label="Create sub-admin" onClick={(event) => event.stopPropagation()}>
        <div className="sub-admins-modal-head">
          <div><h3>Create sub-admin</h3><p>Every field is required unless marked optional. The username and password are generated for you.</p></div>
          <button type="button" className="sub-admins-icon-button" onClick={() => setCreating(false)} aria-label="Close form"><X size={18} /></button>
        </div>
        <SubAdminCreateForm onCreated={handleCreated} />
      </div>
    </div>}

    {viewing && <SubAdminDetailsModal userId={viewing.user_id} username={viewing.username} onClose={() => setViewing(null)} />}

    {pendingDelete && <div className="sub-admins-modal-backdrop" role="presentation" onClick={closeDelete}>
      <div className="sub-admins-modal sub-admins-confirm" role="alertdialog" aria-modal="true" aria-label="Delete sub-admin" onClick={(event) => event.stopPropagation()}>
        <div className="sub-admins-modal-head">
          <div><h3>Delete {pendingDelete.username}?</h3><p>This permanently removes the sub-admin account, its login, and its access to the admin panel.</p></div>
          <button type="button" className="sub-admins-icon-button" onClick={closeDelete} disabled={deleting} aria-label="Close confirmation"><X size={18} /></button>
        </div>
        <div className="sub-admins-warning"><AlertTriangle size={18} /><span>The sub-admin's wallet history is removed with the account. Your owner account and finances are not affected.</span></div>
        {deleteError && <p className="sub-admins-error" role="alert">{deleteError}</p>}
        <div className="sub-admins-confirm-actions">
          <button type="button" className="sub-admins-secondary" onClick={closeDelete} disabled={deleting}>Cancel</button>
          <button type="button" className="sub-admins-danger-solid" onClick={() => void confirmDelete()} disabled={deleting}>
            {deleting ? <><Loader2 size={16} className="sub-admins-spin" /> Deleting…</> : <><Trash2 size={16} /> Delete permanently</>}
          </button>
        </div>
      </div>
    </div>}  </div>;
}
