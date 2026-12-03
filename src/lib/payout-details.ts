export type PayoutMethod = 'bank' | 'paypal_or_volet' | 'crypto';

export type PayoutDetails = {
  bank_name: string;
  account_holder: string;
  account_number: string;
  paypal_email: string;
  volet_id: string;
  crypto_address: string;
};

export type PayoutSnapshot =
  | { method: 'bank'; player_id: string; bank_name: string; account_holder: string; account_number: string }
  | { method: 'paypal_or_volet'; player_id: string; paypal_email: string | null; volet_id: string | null }
  | { method: 'crypto'; player_id: string; crypto_address: string };

export const emptyPayoutDetails: PayoutDetails = {
  bank_name: '',
  account_holder: '',
  account_number: '',
  paypal_email: '',
  volet_id: '',
  crypto_address: '',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function payoutDetailsProblem(currency: 'ZAR' | 'USD', details: PayoutDetails, method: PayoutMethod): string | null {
  if (method === 'crypto') {
    if (!details.crypto_address.trim()) return 'Enter your crypto wallet address.';
    return null;
  }
  if (currency === 'ZAR') {
    if (!details.bank_name.trim()) return 'Enter your bank name.';
    if (!details.account_holder.trim()) return 'Enter the account holder name.';
    if (!details.account_number.trim()) return 'Enter your bank account number.';
    return null;
  }
  const paypal = details.paypal_email.trim();
  const volet = details.volet_id.trim();
  if (!paypal && !volet) return 'Enter your PayPal email or Volet ID.';
  if (paypal && !EMAIL_PATTERN.test(paypal)) return 'Enter a valid PayPal email address.';
  return null;
}
