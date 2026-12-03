import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { SubAdminDetails } from '@/admin/sub-admin-types';

type Props = { userId: string; username: string; onClose: () => void };

const formatDate = (value: string) => new Date(value).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export default function SubAdminDetailsModal({ userId, username, onClose }: Props) {
  const [details, setDetails] = useState<SubAdminDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await supabase
        .from('sub_admin_details')
        .select('user_id, first_name, surname, email, residence, id_number, phone, date_of_birth, country, emergency_contact_name, emergency_contact_phone, role_position, notes, created_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (cancelled) return;
      if (result.error) setError('The details could not be loaded.');
      else if (!result.data) setError('No details are on file for this sub-admin.');
      else setDetails(result.data as SubAdminDetails);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const rows: Array<[string, string | null | undefined]> = details ? [
    ['Name', `${details.first_name} ${details.surname}`],
    ['Email', details.email],
    ['Phone', details.phone],
    ['Date of birth', formatDate(details.date_of_birth)],
    ['Country', details.country],
    ['Place of residence', details.residence],
    ['ID number', details.id_number],
    ['Emergency contact', `${details.emergency_contact_name} (${details.emergency_contact_phone})`],
    ['Role / position', details.role_position],
    ['Notes', details.notes],
    ['Registered', formatDate(details.created_at)],
  ] : [];

  return <div className="sub-admins-modal-backdrop" role="presentation" onClick={onClose}>
    <div className="sub-admins-modal" role="dialog" aria-modal="true" aria-label={`Details for ${username}`} onClick={(event) => event.stopPropagation()}>
      <div className="sub-admins-modal-head">
        <div><h3>{username}</h3><p>Sub-admin details</p></div>
        <button type="button" className="sub-admins-icon-button" onClick={onClose} aria-label="Close details"><X size={18} /></button>
      </div>
      {loading && <p className="sub-admins-empty">Loading details…</p>}
      {error && <p className="sub-admins-error" role="alert">{error}</p>}
      {details && <dl className="sub-admins-detail-list">
        {rows.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
    </div>
  </div>;
}
