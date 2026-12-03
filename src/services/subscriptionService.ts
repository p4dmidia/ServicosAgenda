import { supabase } from '../lib/supabase';
import { SubscriptionPlan, ClientSubscription } from '../types';

export function mapDbPlanToAppPlan(row: any): SubscriptionPlan {
  let incServices: string[] = [];
  if (Array.isArray(row.included_services)) {
    incServices = row.included_services;
  } else if (typeof row.included_services === 'string') {
    try {
      incServices = JSON.parse(row.included_services);
    } catch {
      incServices = row.included_services.split(',').map((s: string) => s.trim()).filter(Boolean);
    }
  }

  return {
    id: row.id,
    name: row.name,
    category: row.category || 'Clube de Assinatura',
    price: Number(row.price) || 0,
    interval: (row.interval || 'mensal') as SubscriptionPlan['interval'],
    description: row.description || '',
    includedServices: incServices,
    maxSessionsPerMonth: Number(row.max_sessions_per_month) || 4,
    activeSubscribersCount: Number(row.active_subscribers_count) || 0,
    isPopular: Boolean(row.is_popular),
  };
}

export async function fetchSubscriptionPlans(tenantId?: string, _tenantType?: string): Promise<SubscriptionPlan[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar planos de assinatura no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar planos do clube.');
  }

  return (data || []).map(mapDbPlanToAppPlan);
}

export async function createSubscriptionPlan(
  planData: Omit<SubscriptionPlan, 'id' | 'activeSubscribersCount'>,
  tenantId: string
): Promise<SubscriptionPlan> {
  const payload = {
    tenant_id: tenantId,
    name: planData.name.trim(),
    category: planData.category || 'Clube de Assinatura',
    price: Number(planData.price) || 0,
    interval: planData.interval || 'mensal',
    description: planData.description || '',
    included_services: planData.includedServices || [],
    max_sessions_per_month: Number(planData.maxSessionsPerMonth) || 4,
    is_active: true,
  };

  const { data, error } = await supabase
    .from('subscription_plans')
    .insert(payload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar plano de assinatura no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar o plano no banco de dados.');
  }

  return mapDbPlanToAppPlan(data);
}

export async function deleteSubscriptionPlan(planId: string, tenantId: string, _planName?: string): Promise<void> {
  const { error } = await supabase
    .from('subscription_plans')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', planId)
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao desativar plano no Supabase:', error);
    throw new Error(error.message || 'Não foi possível remover o plano no banco de dados.');
  }
}

export async function fetchClientSubscriptions(tenantId?: string): Promise<ClientSubscription[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('client_subscriptions')
    .select(`
      id,
      client_id,
      plan_id,
      status,
      payment_method,
      start_date,
      next_billing_date,
      sessions_used,
      clients:client_id (id, name, phone),
      subscription_plans:plan_id (id, name, price, max_sessions_per_month)
    `)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar assinaturas de clientes no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar assinantes do clube.');
  }

  return (data || []).map((row: any) => {
    const client = row.clients || {};
    const plan = row.subscription_plans || {};
    return {
      id: row.id,
      clientId: row.client_id,
      clientName: client.name || 'Cliente',
      clientPhone: client.phone || '',
      planId: row.plan_id,
      planName: plan.name || 'Plano',
      price: Number(plan.price) || 0,
      status: (row.status || 'Ativo') as ClientSubscription['status'],
      paymentMethod: (row.payment_method || 'PIX Recorrente') as ClientSubscription['paymentMethod'],
      startDate: row.start_date ? new Date(row.start_date).toLocaleDateString('pt-BR') : 'Hoje',
      nextBillingDate: row.next_billing_date ? new Date(row.next_billing_date).toLocaleDateString('pt-BR') : 'Em 30 dias',
      sessionsUsed: Number(row.sessions_used) || 0,
      sessionsTotal: Number(plan.max_sessions_per_month) || 4,
    };
  });
}

const isUuid = (str?: string) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

export async function createClientSubscription(
  sub: Omit<ClientSubscription, 'id'>,
  tenantId: string
): Promise<ClientSubscription> {
  if (!isUuid(sub.planId)) {
    throw new Error('Selecione um plano válido salvo no banco de dados.');
  }

  let finalClientId = sub.clientId;
  if (!isUuid(finalClientId)) {
    const { data: existingClient } = await supabase
      .from('clients')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('phone', sub.clientPhone.trim())
      .maybeSingle();

    if (existingClient?.id) {
      finalClientId = existingClient.id;
    } else {
      const { data: createdClient, error: clientErr } = await supabase
        .from('clients')
        .insert({
          tenant_id: tenantId,
          name: sub.clientName.trim(),
          phone: sub.clientPhone.trim(),
          status: 'Ativo',
        })
        .select('id')
        .single();

      if (clientErr || !createdClient) {
        throw new Error(clientErr?.message || 'Não foi possível vincular ou cadastrar o cliente para a assinatura.');
      }
      finalClientId = createdClient.id;
    }
  }

  const nextBillingIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const { data, error } = await supabase
    .from('client_subscriptions')
    .insert({
      tenant_id: tenantId,
      client_id: finalClientId,
      plan_id: sub.planId,
      status: sub.status || 'Ativo',
      payment_method: sub.paymentMethod || 'PIX Recorrente',
      sessions_used: sub.sessionsUsed || 0,
      next_billing_date: nextBillingIso,
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao salvar assinatura do cliente no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível ativar a assinatura no banco de dados.');
  }

  return {
    ...sub,
    id: data.id,
    clientId: finalClientId,
    startDate: data.start_date ? new Date(data.start_date).toLocaleDateString('pt-BR') : 'Hoje',
    nextBillingDate: data.next_billing_date ? new Date(data.next_billing_date).toLocaleDateString('pt-BR') : 'Em 30 dias',
  };
}

export async function updateClientSubscriptionSession(
  subId: string,
  newSessionsUsed: number,
  tenantId: string
): Promise<void> {
  const { error } = await supabase
    .from('client_subscriptions')
    .update({ sessions_used: newSessionsUsed, updated_at: new Date().toISOString() })
    .eq('id', subId)
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao atualizar sessões da assinatura:', error);
    throw new Error(error.message || 'Não foi possível atualizar o consumo de sessão.');
  }
}

export async function deleteClientSubscription(subId: string, tenantId: string): Promise<void> {
  const { error } = await supabase
    .from('client_subscriptions')
    .delete()
    .eq('id', subId)
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao remover assinatura do cliente:', error);
    throw new Error(error.message || 'Não foi possível remover a assinatura no banco de dados.');
  }
}
