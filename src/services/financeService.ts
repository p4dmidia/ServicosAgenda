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
  try {
    const { data, error } = await supabase
      .from('financial_transactions')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      return data.map((row: any) => ({
        id: row.id,
        tenant_id: row.tenant_id,
        description: row.description,
        amount: Number(row.amount) || 0,
        type: (row.type?.toLowerCase() === 'receita' ? 'receita' : 'despesa') as 'receita' | 'despesa',
        category: row.category || 'Geral',
        payment_method: row.payment_method || 'PIX',
        status: row.status || 'PAGO',
        due_date: row.due_date || new Date().toISOString(),
        created_at: row.created_at || new Date().toISOString(),
      }));
    }
  } catch (err) {
    console.warn('Aviso ao buscar transações financeiras:', err);
  }
  return [];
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
    description: tx.description,
    amount: tx.amount,
    type: tx.type.toUpperCase(),
    category: tx.category,
    payment_method: tx.payment_method,
    status: tx.status || 'PAGO',
    due_date: new Date().toISOString().split('T')[0],
  };

  try {
    const { data, error } = await supabase
      .from('financial_transactions')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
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
  } catch (err) {
    console.warn('Aviso ao salvar transação financeira no Supabase:', err);
  }

  return {
    id: `tx-loc-${Date.now()}`,
    tenant_id: tenantId,
    description: tx.description,
    amount: tx.amount,
    type: tx.type,
    category: tx.category,
    payment_method: tx.payment_method,
    status: tx.status || 'PAGO',
    due_date: new Date().toISOString().split('T')[0],
    created_at: new Date().toISOString(),
  };
}
