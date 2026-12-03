import { Check, X } from 'lucide-react';
import type { AdminReport } from './types';

type Props = {
  reports: AdminReport[];
  resolveReport: (report: AdminReport) => void;
  dismissReport: (report: AdminReport) => void;
};

export default function ReportsPage({ reports, resolveReport, dismissReport }: Props) {
  return <div className="admin-page-table">
    <div className="page-table-header"><h3>Comment Reports</h3><span>{reports.length} reports</span></div>
    {reports.length === 0 ? <div className="empty-state"><X size={28} /><p>No reports filed yet.</p></div> : (
    <div className="admin-table-wrap">
      <table>
        <thead><tr><th>Reporter</th><th>Comment Author</th><th>Comment</th><th>Reason</th><th>Date</th><th>Actions</th></tr></thead>
        <tbody>
          {reports.map((report) => <tr key={report.id}>
            <td><b>{report.reporter_name}</b></td>
            <td><span className="red-text">{report.comment_author}</span></td>
            <td className="report-reason">{report.comment_body}</td>
            <td><small>{report.reason}</small></td>
            <td>{new Date(report.created_at).toLocaleDateString()}</td>
            <td><div className="row-actions">
              <button title="Resolve" onClick={() => resolveReport(report)}><Check size={13} /> Resolve</button>
              <button title="Dismiss" onClick={() => dismissReport(report)}><X size={13} /> Dismiss</button>
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>)}
  </div>;
}
