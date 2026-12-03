import type { AdminTransaction } from './types';

const escapeCsv = (value: string | number | null | undefined) => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function exportTransactionsCsv(transactions: AdminTransaction[], currency: 'ZAR' | 'USD') {
  const rows = transactions.filter((t) => t.currency === currency);
  const header = ['Date', 'Tag', 'Type', 'Subject', 'Player ID', 'Game Tag', 'Currency', 'Amount', 'Status'];
  const lines = rows.map((t) => [
    new Date(t.created_at).toISOString(),
    t.tag ?? '',
    t.type,
    t.subject,
    t.player_id ?? '',
    t.game_tag ?? '',
    t.currency,
    t.amount.toFixed(2),
    t.status,
  ].map(escapeCsv).join(','));
  const csv = [header.join(','), ...lines].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `transactions-${currency}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
