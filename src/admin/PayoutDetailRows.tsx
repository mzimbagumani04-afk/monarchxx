import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { PayoutSnapshot } from '@/lib/payout-details';

type Props = {
  snapshot: PayoutSnapshot | null | undefined;
  onNotice: (message: string) => void;
};

export default function PayoutDetailRows({ snapshot, onNotice }: Props) {
  const [copied, setCopied] = useState(false);

  if (!snapshot) {
    return <div className="payout-detail-row"><span>Details</span><b>Not provided (request made before details were required)</b></div>;
  }

  if (snapshot.method === 'bank') {
    const copyAccountNumber = async () => {
      try {
        await navigator.clipboard.writeText(snapshot.account_number);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch { onNotice('Could not copy account number.'); }
    };
    return <>
      <div className="payout-detail-row">
        <span>Player ID</span>
        <b>{snapshot.player_id}</b>
      </div>
      <div className="payout-detail-row">
        <span>Bank</span>
        <b>{snapshot.bank_name}</b>
      </div>
      <div className="payout-detail-row">
        <span>Account Number</span>
        <b className="payout-copy-row">{snapshot.account_number}
          <button className="payout-copy-btn" onClick={() => void copyAccountNumber()} title="Copy account number">{copied ? <Check size={13} /> : <Copy size={13} />}</button>
        </b>
      </div>
      <div className="payout-detail-row">
        <span>Account Holder</span>
        <b>{snapshot.account_holder}</b>
      </div>
    </>;
  }

  if (snapshot.method === 'crypto') {
    const copyAddress = async () => {
      try {
        await navigator.clipboard.writeText(snapshot.crypto_address);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch { onNotice('Could not copy the wallet address.'); }
    };
    return <>
      <div className="payout-detail-row">
        <span>Player ID</span>
        <b>{snapshot.player_id}</b>
      </div>
      <div className="payout-detail-row">
        <span>Crypto Address</span>
        <b className="payout-copy-row">{snapshot.crypto_address}
          <button className="payout-copy-btn" onClick={() => void copyAddress()} title="Copy wallet address">{copied ? <Check size={13} /> : <Copy size={13} />}</button>
        </b>
      </div>
    </>;
  }

  return <>
    <div className="payout-detail-row">
      <span>Player ID</span>
      <b>{snapshot.player_id}</b>
    </div>
    <div className="payout-detail-row">
      <span>PayPal</span>
      <b>{snapshot.paypal_email || 'Not provided'}</b>
    </div>
    <div className="payout-detail-row">
      <span>Volet ID</span>
      <b>{snapshot.volet_id || 'Not provided'}</b>
    </div>
  </>;
}
