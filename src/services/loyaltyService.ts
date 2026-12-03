import { supabase } from '../lib/supabase';
import { FidelidadeTransaction } from '../types';

export interface LoyaltyAccountDb {
  id: string;
  tenantId: string;
  clientId: string;
  pointsBalance: number;
  cashbackBalance: number;
  totalEarnedCashback: number;
  totalRedeemedCashback: number;
  lastMovementAt: string | null;
}

export async function fetchLoyaltyAccountsFromSupabase(tenantId: string): Promise<LoyaltyAccountDb[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('loyalty_accounts')
    .select('*')
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao buscar loyalty_accounts:', error);
    throw new Error(error.message || 'Erro ao carregar carteiras de fidelidade.');
  }

  return (data || []).map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    clientId: row.client_id,
    pointsBalance: Number(row.points_balance) || 0,
    cashbackBalance: Number(row.cashback_balance) || 0,
    totalEarnedCashback: Number(row.total_earned_cashback) || 0,
    totalRedeemedCashback: Number(row.total_redeemed_cashback) || 0,
    lastMovementAt: row.last_movement_at,
  }));
}

export async function fetchLoyaltyTransactionsFromSupabase(
  tenantId: string,
  clientsMap: Map<string, { name: string }>
): Promise<FidelidadeTransaction[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('loyalty_transactions')
    .select('*, loyalty_accounts(client_id)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar loyalty_transactions:', error);
    throw new Error(error.message || 'Erro ao carregar extrato de fidelidade.');
  }

  return (data || []).map((row: any) => {
    const clientId = row.loyalty_accounts?.client_id || row.account_id;
    const clientName = clientsMap.get(clientId)?.name || 'Cliente';
    const d = row.created_at ? new Date(row.created_at) : null;
    return {
      id: row.id,
      clientId,
      clientName,
      type: (row.type || 'CREDITO') as FidelidadeTransaction['type'],
      points: Number(row.points) || 0,
      cashbackAmount: Number(row.cashback_amount) || 0,
      description: row.description || 'Movimentação de fidelidade',
      date: d && !isNaN(d.getTime())
        ? `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
        : 'Hoje',
    };
  });
}

export async function recordLoyaltyOperationInSupabase(params: {
  tenantId: string;
  clientId: string;
  clientName: string;
  type: 'CREDITO' | 'RESGATE';
  cashbackAmount: number;
  points: number;
  description: string;
}): Promise<{ account: LoyaltyAccountDb; transaction: FidelidadeTransaction }> {
  const { tenantId, clientId, type, cashbackAmount, points, description } = params;
  const multiplier = type === 'CREDITO' ? 1 : -1;
  const nowIso = new Date().toISOString();

  // 1. Buscar ou criar conta em loyalty_accounts
  const { data: existing, error: fetchErr } = await supabase
    .from('loyalty_accounts')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('client_id', clientId)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(fetchErr.message || 'Erro ao consultar conta de fidelidade do cliente.');
  }

  let accountRow = existing;

  if (!accountRow) {
    const { data: created, error: createErr } = await supabase
      .from('loyalty_accounts')
      .insert({
        tenant_id: tenantId,
        client_id: clientId,
        points_balance: Math.max(0, points * multiplier),
        cashback_balance: Math.max(0, cashbackAmount * multiplier),
        total_earned_cashback: type === 'CREDITO' ? cashbackAmount : 0,
        total_redeemed_cashback: type === 'RESGATE' ? cashbackAmount : 0,
        last_movement_at: nowIso,
      })
      .select()
      .single();

    if (createErr || !created) {
      throw new Error(createErr?.message || 'Não foi possível criar carteira de fidelidade no banco.');
    }
    accountRow = created;
  } else {
    const newCashback = Math.max(0, Number(accountRow.cashback_balance || 0) + cashbackAmount * multiplier);
    const newPoints = Math.max(0, Number(accountRow.points_balance || 0) + points * multiplier);
    const newEarned = Number(accountRow.total_earned_cashback || 0) + (type === 'CREDITO' ? cashbackAmount : 0);
    const newRedeemed = Number(accountRow.total_redeemed_cashback || 0) + (type === 'RESGATE' ? cashbackAmount : 0);

    const { data: updated, error: updErr } = await supabase
      .from('loyalty_accounts')
      .update({
        points_balance: newPoints,
        cashback_balance: newCashback,
        total_earned_cashback: newEarned,
        total_redeemed_cashback: newRedeemed,
        last_movement_at: nowIso,
      })
      .eq('id', accountRow.id)
      .select()
      .single();

    if (updErr || !updated) {
      throw new Error(updErr?.message || 'Não foi possível atualizar o saldo de fidelidade no banco.');
    }
    accountRow = updated;
  }

  // 2. Registrar transação imutável em loyalty_transactions
  const { data: txRow, error: txErr } = await supabase
    .from('loyalty_transactions')
    .insert({
      tenant_id: tenantId,
      account_id: accountRow.id,
      type,
      points: points * multiplier,
      cashback_amount: cashbackAmount * multiplier,
      description,
    })
    .select()
    .single();

  if (txErr || !txRow) {
    throw new Error(txErr?.message || 'Não foi possível gravar o lançamento no extrato de fidelidade.');
  }

  return {
    account: {
      id: accountRow.id,
      tenantId: accountRow.tenant_id,
      clientId: accountRow.client_id,
      pointsBalance: Number(accountRow.points_balance) || 0,
      cashbackBalance: Number(accountRow.cashback_balance) || 0,
      totalEarnedCashback: Number(accountRow.total_earned_cashback) || 0,
      totalRedeemedCashback: Number(accountRow.total_redeemed_cashback) || 0,
      lastMovementAt: accountRow.last_movement_at,
    },
    transaction: {
      id: txRow.id,
      clientId,
      clientName: params.clientName,
      type,
      points: Number(txRow.points) || 0,
      cashbackAmount: Number(txRow.cashback_amount) || 0,
      description: txRow.description || description,
      date: 'Agora',
    },
  };
}
