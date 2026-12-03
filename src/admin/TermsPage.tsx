import { useEffect, useState } from 'react';
import { FileText, Loader2, Save, Eye } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Props = { onNotice: (message: string) => void };

const DEFAULT_TERMS = `1. Introduction
By creating an account with Monarch Gaming, you agree to be bound by these Terms & Conditions and our Privacy Policy, which is drafted in accordance with the Protection of Personal Information Act, 2013 (POPIA) of South Africa.

2. Information We Collect
We collect and process the following personal information when you register: your full name, surname, game tag, date of birth, email address, country, and wallet currency preference. This information is necessary to provide you with our gaming tournament services.

3. How We Use Your Information
Your personal information is used to: create and manage your player account, process tournament entries and prize payouts, display your game tag and profile within the community, send you notifications about tournaments and rewards, and comply with legal obligations.

4. POPIA Consent
In accordance with POPIA, you consent to Monarch Gaming processing your personal information for the purposes described above. You have the right to: access your personal information, correct inaccurate information, request deletion of your data, withdraw consent at any time, and object to processing. To exercise these rights, contact us through the app.

5. Data Security
We take reasonable technical and organisational measures to safeguard your personal information against unauthorised access, loss, or destruction. Your data is stored securely and access is restricted to authorised personnel only.

6. Data Retention
We retain your personal information for as long as your account is active or as needed to provide our services. You may request deletion of your account and associated data at any time.

7. Sharing of Information
We do not sell your personal information. We may share limited data with third-party payment processors to facilitate deposits and withdrawals, and with tournament partners as needed to verify entries and distribute prizes. All third parties are bound by confidentiality obligations.

8. Eligibility
You must be at least 18 years old to create an account. By registering, you confirm that you meet this age requirement and that all information provided is accurate and truthful.

9. User Conduct
You agree to post only gaming-related content, treat other players with respect, not cheat or exploit the platform, and comply with all tournament rules. Violations may result in account suspension or permanent ban.

10. Changes to These Terms
We may update these Terms & Conditions and Privacy Policy from time to time. Continued use of the platform after changes constitutes acceptance of the updated terms.

11. Contact
For any questions regarding these Terms or your personal information under POPIA, please contact Monarch Gaming through the in-app support or WhatsApp help link.`;

export default function TermsPage({ onNotice }: Props) {
  const [termsText, setTermsText] = useState(DEFAULT_TERMS);
  const [loadedText, setLoadedText] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    const load = async () => {
      const result = await supabase.from('admin_settings').select('value').eq('key', 'terms_and_conditions').maybeSingle();
      if (!result.error && result.data) {
        const text = (result.data as { value: string }).value;
        if (text) { setTermsText(text); setLoadedText(text); }
      }
      setLoading(false);
    };
    void load();

    const channel = supabase
      .channel('terms-settings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admin_settings', filter: 'key=eq.terms_and_conditions' }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, []);

  const saveTerms = async () => {
    setSaving(true);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: 'terms_and_conditions', p_value: termsText.trim() });
    setSaving(false);
    if (error) {
      onNotice('Could not save the Terms & Conditions.');
      return;
    }
    setLoadedText(termsText.trim());
    onNotice('Terms & Conditions saved. They will appear live on the registration page.');
  };

  const resetTerms = () => {
    setTermsText(DEFAULT_TERMS);
    onNotice('Reset to default terms. Click "Save Terms" to apply.');
  };

  const dirty = termsText.trim() !== loadedText.trim();

  return (
    <div className="settings-page">
      <div className="settings-section">
        <div className="page-table-header">
          <h3>Terms & Conditions (POPIA)</h3>
          <span>Edit the Terms & Conditions and Privacy Policy shown on the player registration page. Changes go live immediately after saving.</span>
        </div>
        <div className="settings-list">
          <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '1rem' }}>
            <div className="branding-hint">
              <FileText size={16} />
              <span>Write each section as a numbered heading on its own line, followed by the paragraph text. This content appears in the Terms modal when new players create an account.</span>
            </div>
            <textarea
              className="terms-editor-textarea"
              value={termsText}
              onChange={(event) => setTermsText(event.target.value)}
              rows={20}
              disabled={loading}
              placeholder="Enter your Terms & Conditions and Privacy Policy text here..."
            />
            <div className="branding-controls">
              <button className="branding-save-btn" onClick={() => void saveTerms()} disabled={saving || loading || !dirty}>
                {saving ? <><Loader2 size={16} className="spin" /> Saving…</> : <><Save size={16} /> Save Terms</>}
              </button>
              <button className="branding-reset-btn" onClick={resetTerms} disabled={saving || loading}>
                Reset to Default
              </button>
              <button className="branding-upload-btn" onClick={() => setShowPreview((value) => !value)} disabled={loading}>
                <><Eye size={18} /> {showPreview ? 'Hide Preview' : 'Preview'}</>
              </button>
            </div>
            {showPreview && (
              <div className="terms-preview-panel">
                <div className="auth-terms-header"><FileText size={24} /><h2>Terms & POPIA Privacy Policy</h2></div>
                <div className="terms-preview-scroll">
                  {termsText.trim().split('\n').map((line, index) => {
                    const isHeading = /^\d+\.\s/.test(line.trim());
                    return isHeading
                      ? <h3 key={index}>{line.trim()}</h3>
                      : <p key={index}>{line}</p>;
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
