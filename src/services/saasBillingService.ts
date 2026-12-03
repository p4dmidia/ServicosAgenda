import { supabase } from '../lib/supabase';

export interface SaasInvoiceItem {
  id: string;
  tenantId: string;
  planId: string;
  planName: string;
  amount: number;
  billingCycle: 'monthly' | 'quarterly' | 'yearly';
  status: 'pending' | 'paid' | 'expired' | 'refunded' | 'canceled';
  gateway: string;
  paymentMethod: string;
  externalReference?: string;
  pixCopyPaste?: string;
  paidAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  tenantId: string | null;
  userId: string | null;
  action: string;
  resource: string;
  resourceId: string | null;
  details: Record<string, any>;
  createdAt: string;
}

function mapInvoice(row: any): SaasInvoiceItem {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    planId: row.plan_id,
    planName: row.plan_name,
    amount: Number(row.amount) || 0,
    billingCycle: (row.billing_cycle || 'monthly') as SaasInvoiceItem['billingCycle'],
    status: (row.status || 'pending') as SaasInvoiceItem['status'],
    gateway: row.gateway || 'pix_manual',
    paymentMethod: row.payment_method || 'pix',
    externalReference: row.external_reference || undefined,
    pixCopyPaste: row.pix_copy_paste || undefined,
    paidAt: row.paid_at || null,
    expiresAt: row.expires_at || null,
    createdAt: row.created_at,
  };
}

export async function fetchSaasInvoicesFromSupabase(tenantId?: string): Promise<SaasInvoiceItem[]> {
  let query = supabase
    .from('saas_invoices')
    .select('*')
    .order('created_at', { ascending: false });

  if (tenantId) {
    query = query.eq('tenant_id', tenantId);
  }

  const { data, error } = await query;
  if (error) {
    console.error('Erro ao buscar saas_invoices:', error);
    throw new Error(error.message || 'Erro ao carregar faturas SaaS.');
  }

  return (data || []).map(mapInvoice);
}

export async function createPendingSaasInvoiceInSupabase(params: {
  tenantId: string;
  planId: 'starter' | 'pro' | 'enterprise';
  planName: string;
  amount: number;
  billingCycle: 'monthly' | 'yearly';
  externalReference: string;
  pixCopyPaste: string;
}): Promise<SaasInvoiceItem> {
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('saas_invoices')
    .insert({
      tenant_id: params.tenantId,
      plan_id: params.planId,
      plan_name: params.planName,
      amount: params.amount,
      billing_cycle: params.billingCycle,
      status: 'pending',
      gateway: 'pix_manual',
      payment_method: 'pix',
      external_reference: params.externalReference,
      pix_copy_paste: params.pixCopyPaste,
      expires_at: expiresAt,
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar fatura SaaS:', error);
    throw new Error(error?.message || 'Não foi possível registrar a fatura no banco de dados.');
  }

  return mapInvoice(data);
}

export async function approveSaasInvoiceInSupabase(
  invoice: SaasInvoiceItem,
  actorUserId?: string | null
): Promise<SaasInvoiceItem> {
  const nowIso = new Date().toISOString();
  const daysToAdd = invoice.billingCycle === 'yearly' ? 365 : invoice.billingCycle === 'quarterly' ? 90 : 30;
  const expiresAt = new Date(Date.now() + daysToAdd * 24 * 60 * 60 * 1000).toISOString();

  const { data: updatedInv, error: invError } = await supabase
    .from('saas_invoices')
    .update({
      status: 'paid',
      paid_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', invoice.id)
    .select()
    .single();

  if (invError || !updatedInv) {
    throw new Error(invError?.message || 'Erro ao aprovar fatura SaaS.');
  }

  const normalizedPlanLabel =
    invoice.planId === 'enterprise'
      ? 'Enterprise'
      : invoice.planId === 'starter'
      ? 'Bronze'
      : 'Pro';

  const monthlyEquivalent =
    invoice.billingCycle === 'yearly'
      ? Number((invoice.amount / 12).toFixed(2))
      : invoice.amount;

  const { error: tenantErr } = await supabase
    .from('tenants')
    .update({
      status: 'ativo',
      plan: normalizedPlanLabel,
      monthly_fee: monthlyEquivalent,
      subscription_status: 'active',
      current_plan: invoice.planId,
      subscription_expires_at: expiresAt,
    })
    .eq('id', invoice.tenantId);

  if (tenantErr) {
    throw new Error(tenantErr.message || 'Fatura marcada como paga, mas houve erro ao atualizar o plano da empresa.');
  }

  await createAuditLogInSupabase({
    tenantId: invoice.tenantId,
    userId: actorUserId || null,
    action: 'APPROVE_SAAS_INVOICE',
    resource: 'saas_invoices',
    resourceId: invoice.id,
    details: {
      planId: invoice.planId,
      planName: invoice.planName,
      amount: invoice.amount,
      billingCycle: invoice.billingCycle,
      expiresAt,
    },
  }).catch(() => {});

  return mapInvoice(updatedInv);
}

export async function updateSaasInvoiceStatusInSupabase(
  invoice: SaasInvoiceItem,
  status: 'canceled' | 'refunded' | 'expired',
  actorUserId?: string | null
): Promise<SaasInvoiceItem> {
  const { data, error } = await supabase
    .from('saas_invoices')
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', invoice.id)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Erro ao atualizar status da fatura.');
  }

  await createAuditLogInSupabase({
    tenantId: invoice.tenantId,
    userId: actorUserId || null,
    action: `SAAS_INVOICE_${status.toUpperCase()}`,
    resource: 'saas_invoices',
    resourceId: invoice.id,
    details: { amount: invoice.amount, planName: invoice.planName },
  }).catch(() => {});

  return mapInvoice(data);
}

export async function fetchAuditLogsFromSupabase(limit: number = 100): Promise<AuditLogItem[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Erro ao buscar audit_logs:', error);
    throw new Error(error.message || 'Erro ao carregar logs de auditoria.');
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    tenantId: row.tenant_id || null,
    userId: row.user_id || null,
    action: row.action,
    resource: row.resource,
    resourceId: row.resource_id || null,
    details: (row.details && typeof row.details === 'object' ? row.details : {}) as Record<string, any>,
    createdAt: row.created_at,
  }));
}

export async function createAuditLogInSupabase(params: {
  tenantId?: string | null;
  userId?: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  details?: Record<string, any>;
}): Promise<void> {
  const { error } = await supabase.from('audit_logs').insert({
    tenant_id: params.tenantId || null,
    user_id: params.userId || null,
    action: params.action,
    resource: params.resource,
    resource_id: params.resourceId || null,
    details: (params.details || {}) as any,
  });

  if (error) {
    console.warn('Erro ao registrar audit_log:', error);
  }
}
