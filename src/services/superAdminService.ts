import { supabase } from '../lib/supabase';
import { Database } from '../types/database.types';

export interface AdminSupportTicket {
  id: string;
  tenantId: string;
  subject: string;
  description: string;
  status: string;
  createdAt: string;
}

export async function updateTenantBillingInSupabase(
  tenantId: string,
  updates: {
    plan?: string;
    currentPlan?: 'starter' | 'pro' | 'enterprise';
    monthlyFee?: number;
    subscriptionStatus?: 'trial' | 'active' | 'past_due' | 'canceled' | 'suspended';
    trialEndsAt?: string | null;
    maxProfessionals?: number | null;
    maxAppointmentsMonth?: number | null;
  }
): Promise<void> {
  const payload: Database['public']['Tables']['tenants']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (updates.plan !== undefined) payload.plan = updates.plan;
  if (updates.currentPlan !== undefined) payload.current_plan = updates.currentPlan;
  if (updates.monthlyFee !== undefined) payload.monthly_fee = Number(updates.monthlyFee) || 0;
  if (updates.subscriptionStatus !== undefined) payload.subscription_status = updates.subscriptionStatus;
  if (updates.trialEndsAt !== undefined) payload.trial_ends_at = updates.trialEndsAt;
  if (updates.maxProfessionals !== undefined) payload.max_professionals = updates.maxProfessionals;
  if (updates.maxAppointmentsMonth !== undefined) payload.max_appointments_month = updates.maxAppointmentsMonth;

  const { error } = await supabase
    .from('tenants')
    .update(payload)
    .eq('id', tenantId);

  if (error) {
    throw new Error(error.message || 'Erro ao atualizar plano/trial da empresa.');
  }
}

export async function deleteTenantInSupabase(tenantId: string): Promise<void> {
  const { error } = await supabase
    .from('tenants')
    .delete()
    .eq('id', tenantId);

  if (error) {
    throw new Error(error.message || 'Não foi possível excluir a empresa do banco de dados.');
  }
}

export async function fetchAllSupportTicketsForAdmin(): Promise<AdminSupportTicket[]> {
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    console.warn('Aviso ao buscar support_tickets globais:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    tenantId: row.tenant_id,
    subject: row.subject || 'Sem assunto',
    description: row.description || '',
    status: row.status || 'Aberto',
    createdAt: row.created_at
      ? new Date(row.created_at).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Agora',
  }));
}

export async function updateSupportTicketStatusForAdmin(
  ticketId: string,
  status: 'Aberto' | 'Em Atendimento' | 'Resolvido'
): Promise<void> {
  const { error } = await supabase
    .from('support_tickets')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', ticketId);

  if (error) {
    throw new Error(error.message || 'Não foi possível atualizar o status do chamado.');
  }
}
