import { supabase } from '@/lib/supabase';

export type WalletContribution = { id: string; contributor_name: string; contributor_user_id: string | null; amount: number; created_at: string; reason?: string };

export type WalletMemberAllocation = { name: string; amount: number };
export type WalletDistribution = { id: string; recipient_name: string; amount: number; share_type: string; share_percentage: number; created_at: string };

export type DistributionShare = { name: string; amount: number; percentage: number; share_type: 'contribution' | 'entitlement' };

/**
 * Preview the fair distribution for a group by fetching contributions and members
 * from the server-side _compute_fair_distribution RPC.
 */
export async function previewFairDistribution(
  groupType: 'clan' | 'team',
  groupId: string,
  balance: number,
): Promise<DistributionShare[]> {
  if (balance <= 0) return [];
  const { data, error } = await supabase.rpc('_compute_fair_distribution', {
    p_group_type: groupType,
    p_group_id: groupId,
    p_balance: balance,
  });
  if (error || !data) return [];
  return (data as Array<{ name: string; amount: number; share_type: 'contribution' | 'entitlement'; percentage: number }>).map((row) => ({
    name: row.name,
    amount: Number(row.amount),
    percentage: Number(row.percentage),
    share_type: row.share_type,
  }));
}

export type ContributionPreview = { grossAmount: number; adminFee: number; netAmount: number; rate: number };

export function previewGroupContribution(
  amount: number,
  payerCurrency: 'ZAR' | 'USD',
  walletCurrency: 'ZAR' | 'USD',
  usdZarRate: number,
): ContributionPreview {
  if (payerCurrency === walletCurrency) {
    const net = Math.round(amount * 100) / 100;
    return { grossAmount: net, adminFee: 0, netAmount: net, rate: 1 };
  }
  const gross = Math.round((payerCurrency === 'USD' ? amount * usdZarRate : amount / usdZarRate) * 100) / 100;
  const adminFee = Math.round(gross * 0.025 * 100) / 100;
  return { grossAmount: gross, adminFee, netAmount: Math.round((gross - adminFee) * 100) / 100, rate: usdZarRate };
}

export async function convertGroupContribution(
  groupType: 'clan' | 'team',
  groupId: string,
  amount: number,
  reason: string,
): Promise<{ success: boolean; error?: string; baseAmount?: number; adminFee?: number; exchangeRate?: number; payerCurrency?: 'ZAR' | 'USD'; baseCurrency?: 'ZAR' | 'USD' }> {
  const { data, error } = await supabase.functions.invoke('convert-group-contribution', { body: { groupType, groupId, amount, reason } });
  if (error || !data || data.success !== true) return { success: false, error: 'Could not complete the contribution.' };
  return { success: true, baseAmount: Number(data.base_amount), adminFee: Number(data.admin_fee), exchangeRate: Number(data.exchange_rate), payerCurrency: data.payer_currency, baseCurrency: data.base_currency };
}

export async function loadGroupWalletCurrency(groupType: 'clan' | 'team', groupId: string): Promise<'ZAR' | 'USD' | null> {
  const { data, error } = await supabase.rpc('group_wallet_currency', { p_group_type: groupType, p_group_id: groupId });
  if (error || (data !== 'ZAR' && data !== 'USD')) return null;
  return data;
}

export async function distributeGroupWallet(
  sourceType: 'clan' | 'team',
  sourceId: string,
  allocations?: WalletMemberAllocation[],
): Promise<{ success: boolean; error?: string; distributed?: number; retained?: number }> {
  await supabase.functions.invoke('refresh-usd-zar-rate');
  const payload = allocations && allocations.length > 0
    ? allocations.map((a) => ({ name: a.name, amount: a.amount }))
    : null;
  const { data, error } = await supabase.rpc('distribute_group_wallet', {
    p_source_type: sourceType,
    p_source_id: sourceId,
    p_allocations: payload,
  });
  if (error) return { success: false, error: 'Could not complete the distribution.' };
  const result = data as { success: boolean; distributed: number; retained: number } | null;
  return { success: true, distributed: result?.distributed, retained: result?.retained };
}

/**
 * Sets the entry fee for a clan or team (leader-only).
 */
export async function setGroupEntryFee(
  groupType: 'clan' | 'team',
  groupId: string,
  amount: number,
  currency: 'ZAR' | 'USD',
): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.rpc('set_group_entry_fee', {
    p_group_type: groupType,
    p_group_id: groupId,
    p_amount: amount,
    p_currency: currency,
  });
  return error ? { success: false, error: 'Could not set the entry fee.' } : { success: true };
}

export type VoteStatus = {
  yes_votes: number;
  no_votes: number;
  total_members: number;
  yes_percentage: number;
  threshold_reached: boolean;
};

/**
 * Casts a vote for auto-distribution. If 60%+ vote yes, distribution runs automatically.
 */
export async function voteAutoDistribution(
  groupType: 'clan' | 'team',
  groupId: string,
  vote: 'yes' | 'no',
): Promise<{ success: boolean; error?: string; status?: VoteStatus & { distributed?: boolean } }> {
  const { data, error } = await supabase.rpc('vote_auto_distribution', {
    p_group_type: groupType,
    p_group_id: groupId,
    p_vote: vote,
  });
  if (error) return { success: false, error: 'Could not register your vote.' };
  return { success: true, status: data as VoteStatus & { distributed?: boolean } };
}

/**
 * Gets the current vote status for a group without casting a vote.
 */
export async function getGroupVoteStatus(
  groupType: 'clan' | 'team',
  groupId: string,
): Promise<VoteStatus | null> {
  const { data, error } = await supabase.rpc('get_group_vote_status', {
    p_group_type: groupType,
    p_group_id: groupId,
  });
  if (error || !data) return null;
  return data as VoteStatus;
}

/**
 * Legacy personal wallet helpers used by the standalone wallet page.
 */
export async function deductFromPersonalWallet(amount: number, description: string): Promise<{ success: boolean; error?: string }> {
  const settingsRes = await supabase.from('wallet_settings').select('*').eq('id', 'global').maybeSingle();
  if (settingsRes.error || !settingsRes.data) return { success: false, error: 'Could not load your wallet.' };
  const currentBalance = Number(settingsRes.data.balance);
  if (currentBalance < amount) return { success: false, error: 'Insufficient funds in your personal wallet.' };

  const newBalance = currentBalance - amount;
  const updateRes = await supabase.from('wallet_settings').update({ balance: newBalance, updated_at: new Date().toISOString() }).eq('id', 'global').select().maybeSingle();
  if (updateRes.error) return { success: false, error: 'Could not deduct from your wallet.' };

  const txRes = await supabase.from('wallet_transactions').insert({ direction: 'debit', amount, title: 'Contribution', description, occurred_at: 'Just now', accent: 'red' }).select().maybeSingle();
  if (txRes.error) return { success: false, error: 'Could not log the transaction.' };

  return { success: true };
}

/**
 * Adds a credit transaction to the player's personal wallet and updates the balance.
 */
export async function creditPersonalWallet(amount: number, description: string): Promise<{ success: boolean; error?: string }> {
  const settingsRes = await supabase.from('wallet_settings').select('*').eq('id', 'global').maybeSingle();
  if (settingsRes.error || !settingsRes.data) return { success: false, error: 'Could not load your wallet.' };
  const newBalance = Number(settingsRes.data.balance) + amount;
  const updateRes = await supabase.from('wallet_settings').update({ balance: newBalance, updated_at: new Date().toISOString() }).eq('id', 'global').select().maybeSingle();
  if (updateRes.error) return { success: false, error: 'Could not update your wallet.' };
  const txRes = await supabase.from('wallet_transactions').insert({ direction: 'credit', amount, title: 'Distribution', description, occurred_at: 'Just now', accent: 'green' }).select().maybeSingle();
  if (txRes.error) return { success: false, error: 'Could not log the transaction.' };
  return { success: true };
}
