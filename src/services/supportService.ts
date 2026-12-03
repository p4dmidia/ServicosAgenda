import { supabase } from '../lib/supabase';

export interface SupportTicketItem {
  id: string;
  tenantId: string;
  subject: string;
  description: string;
  status: string;
  createdAt: string;
}

export async function fetchSupportTicketsFromSupabase(tenantId: string): Promise<SupportTicketItem[]> {
  if (!tenantId) return [];
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar support_tickets:', error);
    throw new Error(error.message || 'Erro ao carregar chamados.');
  }

  return (data || []).map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    subject: row.subject,
    description: row.description || '',
    status: row.status || 'Aberto',
    createdAt: row.created_at
      ? new Date(row.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'Agora',
  }));
}

export async function createSupportTicketInSupabase(params: {
  tenantId: string;
  userId?: string;
  subject: string;
  description?: string;
}): Promise<SupportTicketItem> {
  const { data, error } = await supabase
    .from('support_tickets')
    .insert({
      tenant_id: params.tenantId,
      user_id: params.userId || null,
      subject: params.subject.trim(),
      description: params.description?.trim() || '',
      status: 'Aberto',
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível registrar o chamado no banco de dados.');
  }

  return {
    id: data.id,
    tenantId: data.tenant_id,
    subject: data.subject,
    description: data.description || '',
    status: data.status || 'Aberto',
    createdAt: 'Agora',
  };
}
