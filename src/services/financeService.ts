import { supabase } from '../lib/supabase';

export interface FinancialTransactionDb {
  id: string;
  tenant_id: string;
  description: string;
  amount: number;
  type: 'receita' | 'despesa';
  category: string;
  payment_method: string;
  status: string;
  due_date: string;
  created_at: string;
}

export async function fetchFinancialTransactions(tenantId: string): Promise<FinancialTransactionDb[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('financial_transactions')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar transações financeiras:', error);
    throw new Error(error.message || 'Erro ao carregar lançamentos financeiros.');
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    tenant_id: row.tenant_id,
    description: row.description,
    amount: Number(row.amount) || 0,
    type: (row.type?.toLowerCase() === 'receita' ? 'receita' : 'despesa') as 'receita' | 'despesa',
    category: row.category || 'Geral',
    payment_method: row.payment_method || 'PIX',
    status: row.status || 'PAGO',
    due_date: row.due_date || new Date().toISOString().split('T')[0],
    created_at: row.created_at || new Date().toISOString(),
  }));
}

export async function createFinancialTransaction(
  tenantId: string,
  tx: {
    description: string;
    amount: number;
    type: 'receita' | 'despesa';
    category: string;
    payment_method: string;
    status?: string;
  }
): Promise<FinancialTransactionDb> {
  const payload = {
    tenant_id: tenantId,
    description: tx.description.trim(),
    amount: Number(tx.amount) || 0,
    type: tx.type.toUpperCase(),
    category: tx.category.trim() || 'Geral',
    payment_method: tx.payment_method || 'PIX',
    status: tx.status || 'PAGO',
    due_date: new Date().toISOString().split('T')[0],
  };

  const { data, error } = await supabase
    .from('financial_transactions')
    .insert(payload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao salvar transação financeira no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar o lançamento financeiro no banco de dados.');
  }

  return {
    id: data.id,
    tenant_id: data.tenant_id,
    description: data.description,
    amount: Number(data.amount) || 0,
    type: tx.type,
    category: data.category,
    payment_method: data.payment_method || 'PIX',
    status: data.status,
    due_date: data.due_date,
    created_at: data.created_at,
  };
}
