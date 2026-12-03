import { supabase } from '@/lib/supabase';

export type CurrencyCode = 'ZAR' | 'USD';

const cachedRateKey = 'monarch:usd-zar-rate';
const seededLastKnownRate = 16.65;

function readCachedRate(): number | null {
  try {
    const rate = Number(window.localStorage.getItem(cachedRateKey));
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

export async function loadLiveUsdRate(): Promise<number> {
  const cachedRate = readCachedRate() ?? seededLastKnownRate;
  try {
    const response = await fetch('https://api.frankfurter.app/latest?from=USD&to=ZAR');
    if (!response.ok) return cachedRate;
    const data = await response.json() as { rates?: { ZAR?: number } };
    const rate = Number(data.rates?.ZAR);
    if (!Number.isFinite(rate) || rate <= 0) return cachedRate;
    try { window.localStorage.setItem(cachedRateKey, String(rate)); } catch { /* storage may be unavailable */ }
    return rate;
  } catch {
    return cachedRate;
  }
}

export function formatMoney(amount: number, currency: CurrencyCode, usdRate: number | null): string {
  if (currency === 'USD') {
    const rate = usdRate ?? readCachedRate() ?? seededLastKnownRate;
    return `${Math.round(amount / rate).toLocaleString()}`;
  }
  return `R${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatUsdWhole(amount: number, usdRate: number | null): string {
  const rate = usdRate ?? readCachedRate() ?? seededLastKnownRate;
  return `${Math.round(amount / rate).toLocaleString()}`;
}

export function formatPlayerAmount(amountZar: number, playerCurrency: CurrencyCode, usdRate: number | null): string {
  if (playerCurrency === 'USD') {
    const rate = usdRate ?? readCachedRate() ?? seededLastKnownRate;
    return `${Math.round(amountZar / rate).toLocaleString()}`;
  }
  return `R${Math.round(amountZar).toLocaleString()}`;
}

export function formatDualCurrency(amountZar: number, usdRate: number | null): string {
  const rate = usdRate ?? readCachedRate() ?? seededLastKnownRate;
  const usd = Math.round((amountZar / rate) * 100) / 100;
  return `R${Math.round(amountZar).toLocaleString()} / ${usd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}

export async function loadPlayerCurrency(): Promise<CurrencyCode> {
  const session = await supabase.auth.getSession();
  const userId = session.data.session?.user.id;
  if (!userId) return 'ZAR';
  const { data } = await supabase.from('player_profiles').select('currency').eq('id', userId).maybeSingle();
  return data?.currency === 'USD' ? 'USD' : 'ZAR';
}
