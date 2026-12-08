import { supabase } from '../lib/supabase';
import { AuditLogItem } from './saasBillingService';

export interface AdminSupportTicket {
  id: string;
  tenantId: string;
  subject: string;
  description: string;
  status: string;
  createdAt: string;
}

async function invokeSuperAdminAction<T = any>(payload: Record<string, unknown>): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;

  if (!accessToken) {
    throw new Error('Sessão expirada. Faça login novamente como Super Admin.');
  }

  const supabaseUrl = ((import.meta as any).env?.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const anonKey = ((import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl) {
    throw new Error('VITE_SUPABASE_URL não configurada no ambiente.');
  }

  const res = await fetch(`${supabaseUrl}/functions/v1/super-admin-actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...(anonKey ? { apikey: anonKey } : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.error || `Falha na ação administrativa (HTTP ${res.status}).`);
  }

  return data as T;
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
  await invokeSuperAdminAction({
    action: 'update_tenant_billing',
    tenantId,
    ...updates,
  });
}

export async function toggleTenantStatusForAdmin(
  tenantId: string,
  status: 'ativo' | 'suspenso'
): Promise<void> {
  await invokeSuperAdminAction({
    action: 'toggle_tenant_status',
    tenantId,
    status,
  });
}

export async function deleteTenantInSupabase(tenantId: string): Promise<void> {
  await invokeSuperAdminAction({
    action: 'delete_tenant',
    tenantId,
  });
}

export async function fetchAllSupportTicketsForAdmin(): Promise<AdminSupportTicket[]> {
  const data = await invokeSuperAdminAction<{ success: boolean; tickets: AdminSupportTicket[] }>({
    action: 'list_support_tickets',
  });
  return data.tickets || [];
}

export async function updateSupportTicketStatusForAdmin(
  ticketId: string,
  status: 'Aberto' | 'Em Atendimento' | 'Resolvido'
): Promise<void> {
  await invokeSuperAdminAction({
    action: 'update_ticket_status',
    ticketId,
    status,
  });
}

export async function fetchGlobalAuditLogsForAdmin(limit: number = 100): Promise<AuditLogItem[]> {
  const data = await invokeSuperAdminAction<{ success: boolean; logs: AuditLogItem[] }>({
    action: 'list_audit_logs',
    limit,
  });
  return data.logs || [];
}
