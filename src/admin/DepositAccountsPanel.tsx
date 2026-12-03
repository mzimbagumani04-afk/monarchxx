import { useCallback, useEffect, useState } from 'react';
import { Landmark, Pencil, Plus, Wallet, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { DEPOSIT_METHODS_BY_CURRENCY, DEPOSIT_METHOD_LABELS, type DepositAccount, type DepositCurrency, type DepositMethod } from '@/lib/deposits';

type Props = {
  onNotice: (message: string) => void;
};

type AccountForm = {
  currency: DepositCurrency;
  method: DepositMethod;
  bank_name: string;
  account_holder: string;
  account_number: string;
  branch_code: string;
  is_active: boolean;
};

const emptyForm = (): AccountForm => ({ currency: 'ZAR', method: 'bank', bank_name: '', account_holder: '', account_number: '', branch_code: '', is_active: true });

export default function DepositAccountsPanel({ onNotice }: Props) {
  const [accounts, setAccounts] = useState<DepositAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AccountForm | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAccounts = useCallback(async () => {
    const result = await supabase
      .from('deposit_accounts')
      .select('id, currency, method, bank_name, account_holder, account_number, branch_code, is_active')
      .order('currency', { ascending: true });
    if (result.error || !result.data) { setLoading(false); onNotice('Could not load deposit accounts.'); return; }
    setAccounts(result.data as DepositAccount[]);
    setLoading(false);
  }, [onNotice]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const openAdd = () => { setEditingId(null); setForm(emptyForm()); };
  const openEdit = (account: DepositAccount) => {
    setEditingId(account.id);
    setForm({
      currency: account.currency,
      method: account.method,
      bank_name: account.bank_name ?? '',
      account_holder: account.account_holder,
      account_number: account.account_number,
      branch_code: account.branch_code ?? '',
      is_active: account.is_active,
    });
  };
  const closeForm = () => { setForm(null); setEditingId(null); };

  const updateCurrency = (currency: DepositCurrency) => {
    if (!form) return;
    setForm({ ...form, currency, method: DEPOSIT_METHODS_BY_CURRENCY[currency][0] });
  };

  const saveAccount = async () => {
    if (!form) return;
    if (!form.account_holder.trim() || !form.account_number.trim()) { onNotice('Enter the account holder and account number.'); return; }
    if (form.currency === 'ZAR' && form.method === 'bank' && !form.bank_name.trim()) { onNotice('Enter the bank name.'); return; }
    setBusy(true);
    const fields = {
      currency: form.currency,
      method: form.method,
      bank_name: form.currency === 'ZAR' && form.method === 'bank' ? form.bank_name.trim() : null,
      account_holder: form.account_holder.trim(),
      account_number: form.account_number.trim(),
      branch_code: form.currency === 'ZAR' && form.method === 'bank' && form.branch_code.trim() ? form.branch_code.trim() : null,
      is_active: form.is_active,
      updated_at: new Date().toISOString(),
    };
    const result = editingId
      ? await supabase.from('deposit_accounts').update(fields).eq('id', editingId)
      : await supabase.from('deposit_accounts').insert(fields);
    setBusy(false);
    if (result.error) {
      onNotice(result.error.code === '23505' ? `A ${DEPOSIT_METHOD_LABELS[form.method]} account for ${form.currency} already exists. Edit that one instead.` : 'Could not save the deposit account.');
      return;
    }
    closeForm();
    onNotice('Deposit account saved.');
    void loadAccounts();
  };

  const setField = <K extends keyof AccountForm>(key: K, value: AccountForm[K]) => {
    if (form) setForm({ ...form, [key]: value });
  };

  return <section className="admin-page-table dep-admin-section">
    <div className="page-table-header">
      <h3>Deposit Accounts</h3>
      <button className="dep-admin-add" onClick={openAdd}><Plus size={15} /> Add deposit account</button>
    </div>

    {loading ? <div className="dep-admin-empty">Loading accounts…</div> : accounts.length === 0 ? (
      <div className="empty-state"><Landmark size={28} /><p>No deposit accounts yet. Add a ZAR bank account and USD accounts so players can deposit.</p></div>
    ) : (
      <div className="dep-admin-account-grid">
        {accounts.map((account) => <article className={`dep-admin-account ${account.is_active ? '' : 'inactive'}`} key={account.id}>
          <div className="dep-admin-account-head">
            {account.currency === 'USD' ? <Wallet size={18} /> : <Landmark size={18} />}
            <b>{DEPOSIT_METHOD_LABELS[account.method]}</b>
            <span className="dep-admin-currency">{account.currency}</span>
          </div>
          <dl>
            {account.bank_name && <div><dt>Bank</dt><dd>{account.bank_name}</dd></div>}
            <div><dt>{account.method === 'paypal' ? 'PayPal holder' : 'Holder'}</dt><dd>{account.account_holder}</dd></div>
            <div><dt>{account.method === 'paypal' ? 'PayPal email' : 'Account'}</dt><dd>{account.account_number}</dd></div>
            {account.branch_code && <div><dt>Branch</dt><dd>{account.branch_code}</dd></div>}
          </dl>
          <div className="dep-admin-account-foot">
            <span className={`dep-admin-status ${account.is_active ? 'approved' : 'rejected'}`}>{account.is_active ? 'Active' : 'Hidden from players'}</span>
            <button className="dep-admin-secondary" onClick={() => openEdit(account)}><Pencil size={13} /> Edit</button>
          </div>
        </article>)}
      </div>
    )}

    {form && <div className="dep-admin-backdrop" role="dialog" aria-modal="true">
      <div className="dep-admin-modal">
        <button className="dep-admin-close" onClick={closeForm} aria-label="Close"><X size={18} /></button>
        <h3>{editingId ? 'Edit deposit account' : 'Add deposit account'}</h3>
        <label>Currency
          <select value={form.currency} disabled={Boolean(editingId)} onChange={(event) => updateCurrency(event.target.value as DepositCurrency)}>
            <option value="ZAR">ZAR (South African players)</option>
            <option value="USD">USD (players outside South Africa)</option>
          </select>
        </label>
        <label>Method
          <select value={form.method} disabled={Boolean(editingId)} onChange={(event) => setField('method', event.target.value as DepositMethod)}>
            {DEPOSIT_METHODS_BY_CURRENCY[form.currency].map((item) => <option key={item} value={item}>{DEPOSIT_METHOD_LABELS[item]}</option>)}
          </select>
        </label>
        {form.currency === 'ZAR' && form.method === 'bank' && <label>Bank name
          <input value={form.bank_name} onChange={(event) => setField('bank_name', event.target.value)} placeholder="e.g. Capitec" />
        </label>}
        <label>{form.method === 'paypal' ? 'PayPal account holder' : form.currency === 'ZAR' ? 'Account holder name' : 'Account name'}
          <input value={form.account_holder} onChange={(event) => setField('account_holder', event.target.value)} placeholder={form.method === 'paypal' ? 'Name shown on the PayPal account' : 'Full name on the account'} />
        </label>
        <label>{form.method === 'paypal' ? 'PayPal email' : form.currency === 'ZAR' ? 'Account number' : 'Account number or ID'}
          <input value={form.account_number} onChange={(event) => setField('account_number', event.target.value)} placeholder={form.method === 'paypal' ? 'payments@example.com' : form.currency === 'ZAR' ? 'e.g. 1234567890' : 'Account ID or email'} />
        </label>
        {form.currency === 'ZAR' && form.method === 'bank' && <label>Branch code (optional)
          <input value={form.branch_code} onChange={(event) => setField('branch_code', event.target.value)} placeholder="e.g. 470010" />
        </label>}
        <label className="dep-admin-toggle">
          <input type="checkbox" checked={form.is_active} onChange={(event) => setField('is_active', event.target.checked)} />
          Show this account to players
        </label>
        <div className="dep-admin-actions">
          <button className="dep-admin-secondary" onClick={closeForm}>Cancel</button>
          <button className="dep-admin-approve" disabled={busy} onClick={() => void saveAccount()}>{busy ? 'Saving…' : 'Save account'}</button>
        </div>
      </div>
    </div>}
  </section>;
}
