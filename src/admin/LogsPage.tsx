import { Clock3 } from 'lucide-react';
import type { AdminLog } from './types';

type Props = { logs: AdminLog[] };

export default function LogsPage({ logs }: Props) {
  return <div className="admin-page-table">
    <div className="page-table-header"><h3>Owner Activity Logs</h3><span>{logs.length} entries</span></div>
    <div className="logs-full-list">
      {logs.map((log) => <div className="log-full-row" key={log.id}>
        <div className="log-full-icon"><Clock3 size={15} /></div>
        <div className="log-full-copy"><b>{log.message}</b><small>{log.detail ?? 'Owner action'}</small></div>
        <span className="log-full-time">{new Date(log.created_at).toLocaleString()}</span>
      </div>)}
    </div>
  </div>;
}
