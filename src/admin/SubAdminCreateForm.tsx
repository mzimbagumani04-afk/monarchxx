import { useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getCountries } from '@/lib/countries';
import type { Credentials } from '@/admin/sub-admin-types';

type FieldName =
  | 'first_name' | 'surname' | 'email' | 'residence' | 'id_number' | 'phone' | 'date_of_birth' | 'country'
  | 'emergency_contact_name' | 'emergency_contact_phone' | 'role_position' | 'notes' | 'confirmation_code';

type FormValues = Record<FieldName, string>;
type FieldError = { field: FieldName | null; message: string };

const EMPTY_VALUES: FormValues = {
  first_name: '', surname: '', email: '', residence: '', id_number: '', phone: '', date_of_birth: '', country: '',
  emergency_contact_name: '', emergency_contact_phone: '', role_position: '', notes: '', confirmation_code: '',
};

const CREATE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-sub-admin`;
const COUNTRIES = getCountries();

const isFieldName = (value: unknown): value is FieldName => typeof value === 'string' && value in EMPTY_VALUES;

type Props = { onCreated: (credentials: Credentials) => void };

export default function SubAdminCreateForm({ onCreated }: Props) {
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FieldError | null>(null);

  const setValue = (field: FieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (error?.field === field) setError(null);
  };

  const fieldError = (field: FieldName) => (error?.field === field ? error.message : null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { setError({ field: null, message: 'Your session has expired. Sign in again.' }); return; }
      const response = await fetch(CREATE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const payload = (await response.json().catch(() => null)) as { username?: unknown; password?: unknown; error?: unknown; field?: unknown } | null;
      if (!response.ok || typeof payload?.username !== 'string' || typeof payload?.password !== 'string') {
        const message = typeof payload?.error === 'string' ? payload.error : 'The sub-admin could not be created. Check the details and try again.';
        setError({ field: isFieldName(payload?.field) ? payload.field : null, message });
        return;
      }
      setValues(EMPTY_VALUES);
      onCreated({ username: payload.username, password: payload.password });
    } catch {
      setError({ field: null, message: 'Network error. The sub-admin could not be created.' });
    } finally {
      setSubmitting(false);
    }
  };

  const input = (field: FieldName, label: string, options: { type?: string; required?: boolean; placeholder?: string; inputMode?: 'text' | 'numeric' | 'tel' | 'email'; maxLength?: number } = {}) => (
    <label className={fieldError(field) ? 'sub-admins-field has-error' : 'sub-admins-field'}>
      <span>{label}{options.required === false ? ' (optional)' : ''}</span>
      <input
        type={options.type ?? 'text'}
        value={values[field]}
        onChange={(event) => setValue(field, event.target.value)}
        required={options.required !== false}
        placeholder={options.placeholder}
        inputMode={options.inputMode}
        maxLength={options.maxLength}
        disabled={submitting}
        aria-invalid={fieldError(field) ? true : undefined}
      />
      {fieldError(field) && <small className="sub-admins-field-error">{fieldError(field)}</small>}
    </label>
  );

  return <form className="sub-admins-form sub-admins-form-wide" onSubmit={(event) => void submit(event)}>
    <fieldset className="sub-admins-fieldset">
      <legend>Personal details</legend>
      <div className="sub-admins-grid">
        {input('first_name', 'First name')}
        {input('surname', 'Surname')}
        {input('email', 'Email', { type: 'email', inputMode: 'email' })}
        {input('phone', 'Phone number', { type: 'tel', inputMode: 'tel' })}
        {input('date_of_birth', 'Date of birth', { type: 'date' })}
        {input('residence', 'Place of residence')}
        <label className={fieldError('country') ? 'sub-admins-field has-error' : 'sub-admins-field'}>
          <span>Country</span>
          <select value={values.country} onChange={(event) => setValue('country', event.target.value)} required disabled={submitting} aria-invalid={fieldError('country') ? true : undefined}>
            <option value="">Select a country</option>
            {COUNTRIES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          {fieldError('country') && <small className="sub-admins-field-error">{fieldError('country')}</small>}
        </label>
        {input('id_number', 'ID number', { required: false, inputMode: 'numeric', maxLength: 13, placeholder: '13 digits (optional)' })}
      </div>
    </fieldset>

    <fieldset className="sub-admins-fieldset">
      <legend>Emergency contact</legend>
      <div className="sub-admins-grid">
        {input('emergency_contact_name', 'Contact name')}
        {input('emergency_contact_phone', 'Contact number', { type: 'tel', inputMode: 'tel' })}
      </div>
    </fieldset>

    <fieldset className="sub-admins-fieldset">
      <legend>Role and notes</legend>
      <div className="sub-admins-grid">
        {input('role_position', 'Role / position', { required: false, maxLength: 100 })}
      </div>
      <label className={fieldError('notes') ? 'sub-admins-field has-error' : 'sub-admins-field'}>
        <span>Notes (optional)</span>
        <textarea value={values.notes} onChange={(event) => setValue('notes', event.target.value)} rows={3} maxLength={2000} disabled={submitting} />
        {fieldError('notes') && <small className="sub-admins-field-error">{fieldError('notes')}</small>}
      </label>
    </fieldset>

    <fieldset className="sub-admins-fieldset">
      <legend>Confirm</legend>
      {input('confirmation_code', 'Owner confirmation code', { type: 'password' })}
    </fieldset>

    {error && !error.field && <p className="sub-admins-error" role="alert">{error.message}</p>}
    <button type="submit" className="sub-admins-primary" disabled={submitting}>
      <UserPlus size={16} /> {submitting ? 'Verifying and creating…' : 'Create sub-admin'}
    </button>
  </form>;
}
