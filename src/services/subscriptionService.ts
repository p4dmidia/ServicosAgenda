import { supabase } from '../lib/supabase';
import { SubscriptionPlan, ClientSubscription } from '../types';

export const BARBERSHOP_DEFAULT_PLANS: Array<Omit<SubscriptionPlan, 'id' | 'activeSubscribersCount'>> = [
  {
    name: 'Clube VIP Cabelo & Barba Unlimited',
    category: 'Barbearia',
    price: 149.9,
    interval: 'mensal',
    description: 'Cortes e barbas à vontade no mês, com lavagem especial e cerveja cortesia.',
    includedServices: ['Corte Degradê', 'Barba Terapia com Toalha Quente', 'Lavagem'],
    maxSessionsPerMonth: 999,
    isPopular: true,
  },
  {
    name: 'Passaporte Quinzenal (Corte + Barba)',
    category: 'Barbearia',
    price: 89.9,
    interval: 'mensal',
    description: '2 cortes de cabelo e 2 barboterapias completas por mês.',
    includedServices: ['Corte Masculino', 'Barboterapia'],
    maxSessionsPerMonth: 2,
    isPopular: false,
  },
];

export const BEAUTY_DEFAULT_PLANS: Array<Omit<SubscriptionPlan, 'id' | 'activeSubscribersCount'>> = [
  {
    name: 'Clube Facial Rejuvenesce Trimestral',
    category: 'Clínica & Estética',
    price: 490.0,
    interval: 'trimestral',
    description: '1 limpeza de pele profunda ao mês + 1 hidratação com ácido hialurônico.',
    includedServices: ['Limpeza de Pele Profunda', 'Peeling de Diamante', 'Hidratação Facial'],
    maxSessionsPerMonth: 2,
    isPopular: true,
  },
  {
    name: 'Passaporte Drenagem & Detox Corporal',
    category: 'Estética',
    price: 289.0,
    interval: 'mensal',
    description: '4 sessões no mês com drenagem linfática e massagem modeladora.',
    includedServices: ['Drenagem Linfática', 'Massagem Modeladora'],
    maxSessionsPerMonth: 4,
    isPopular: false,
  },
];

export function getDefaultPlansForTenant(tenantId: string, tenantType?: string): SubscriptionPlan[] {
  const isBarber = tenantType === 'barbearia';
  const templates = isBarber ? BARBERSHOP_DEFAULT_PLANS : BEAUTY_DEFAULT_PLANS;
  return templates.map((tpl, index) => ({
    ...tpl,
    id: `default-plan-${index + 1}-${tenantId}`,
    activeSubscribersCount: 0,
  }));
}

export function mapDbPlanToAppPlan(row: any): SubscriptionPlan {
  let incServices: string[] = [];
  if (Array.isArray(row.included_services)) {
    incServices = row.included_services;
  } else if (typeof row.included_services === 'string') {
    try {
      incServices = JSON.parse(row.included_services);
    } catch {
      incServices = row.included_services.split(',').map((s: string) => s.trim());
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

function getDeletedPlanNames(tenantId: string): string[] {
  try {
    const raw = localStorage.getItem(`deleted_plan_names_${tenantId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function addDeletedPlanName(tenantId: string, planName: string) {
  try {
    const list = getDeletedPlanNames(tenantId);
    if (!list.includes(planName)) {
      list.push(planName);
      localStorage.setItem(`deleted_plan_names_${tenantId}`, JSON.stringify(list));
    }
  } catch {}
}

export async function fetchSubscriptionPlans(tenantId?: string, tenantType?: string): Promise<SubscriptionPlan[]> {
  if (!tenantId) return [];

  const deletedNames = getDeletedPlanNames(tenantId);
  const isBarber = tenantType === 'barbearia';
  const defaultTemplates = isBarber ? BARBERSHOP_DEFAULT_PLANS : BEAUTY_DEFAULT_PLANS;

  let remotePlans: SubscriptionPlan[] = [];

  // 1. Consulta planos no Supabase
  try {
    const { data, error } = await supabase
      .from('subscription_plans')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (!error && data) {
      remotePlans = data.map(mapDbPlanToAppPlan);
    }
  } catch (err) {
    console.warn('Aviso ao buscar planos do Supabase:', err);
  }

  // 2. Se algum plano padrão da categoria não existir no banco e não foi deletado pelo usuário, salva no banco!
  const isUuid = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
  if (isUuid(tenantId)) {
    for (const tpl of defaultTemplates) {
      const alreadyExists = remotePlans.some((p) => p.name.trim().toLowerCase() === tpl.name.trim().toLowerCase());
      const wasDeleted = deletedNames.includes(tpl.name);

      if (!alreadyExists && !wasDeleted) {
        try {
          const { data: createdRow, error: insertErr } = await supabase
            .from('subscription_plans')
            .insert({
              tenant_id: tenantId,
              name: tpl.name,
              category: tpl.category,
              price: tpl.price,
              interval: tpl.interval,
              description: tpl.description,
              included_services: tpl.includedServices,
              max_sessions_per_month: tpl.maxSessionsPerMonth,
              is_active: true,
            })
            .select()
            .single();

          if (!insertErr && createdRow) {
            remotePlans.push(mapDbPlanToAppPlan(createdRow));
          }
        } catch (e) {
          // ignore auto-seed error
        }
      }
    }
  }

  // Se o Supabase retornou planos (incluindo os padrões garantidos com UUID)
  if (remotePlans.length > 0) {
    try {
      localStorage.setItem(`subscription_plans_${tenantId}`, JSON.stringify(remotePlans));
    } catch {}
    return remotePlans;
  }

  // 3. Fallback para localStorage
  try {
    const local = localStorage.getItem(`subscription_plans_${tenantId}`);
    if (local) {
      const parsed: SubscriptionPlan[] = JSON.parse(local);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Assegura que os padrões não excluídos continuam presentes no localStorage
        const merged = [...parsed];
        for (const tpl of defaultTemplates) {
          if (!merged.some((p) => p.name.toLowerCase() === tpl.name.toLowerCase()) && !deletedNames.includes(tpl.name)) {
            merged.push({
              ...tpl,
              id: `default-plan-${tpl.name}-${tenantId}`,
              activeSubscribersCount: 0,
            });
          }
        }
        localStorage.setItem(`subscription_plans_${tenantId}`, JSON.stringify(merged));
        return merged;
      }
    }
  } catch {}

  // 4. Fallback inicial padrão
  const defaults = defaultTemplates
    .filter((tpl) => !deletedNames.includes(tpl.name))
    .map((tpl, idx) => ({
      ...tpl,
      id: `default-plan-${idx + 1}-${tenantId}`,
      activeSubscribersCount: 0,
    }));

  try {
    localStorage.setItem(`subscription_plans_${tenantId}`, JSON.stringify(defaults));
  } catch {}

  return defaults;
}

export async function createSubscriptionPlan(
  planData: Omit<SubscriptionPlan, 'id' | 'activeSubscribersCount'>,
  tenantId: string
): Promise<SubscriptionPlan> {
  const tempId = `plan-${Date.now()}`;
  const localPlan: SubscriptionPlan = {
    ...planData,
    id: tempId,
    activeSubscribersCount: 0,
  };

  // 1. Salva no Supabase se possível
  try {
    const payload = {
      tenant_id: tenantId,
      name: planData.name,
      category: planData.category,
      price: planData.price,
      interval: planData.interval,
      description: planData.description,
      included_services: planData.includedServices,
      max_sessions_per_month: planData.maxSessionsPerMonth,
      is_active: true,
    };

    const { data, error } = await supabase
      .from('subscription_plans')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      localPlan.id = data.id;
    }
  } catch (err) {
    console.warn('Aviso ao persistir plano no Supabase:', err);
  }

  // 2. Persiste imediatamente no localStorage preservando os planos existentes
  try {
    const raw = localStorage.getItem(`subscription_plans_${tenantId}`);
    const existing: SubscriptionPlan[] = raw ? JSON.parse(raw) : [];
    const updated = [localPlan, ...existing.filter((p) => p.id !== localPlan.id && p.name !== localPlan.name)];
    localStorage.setItem(`subscription_plans_${tenantId}`, JSON.stringify(updated));
  } catch (err) {
    console.warn('Aviso ao salvar plano no localStorage:', err);
  }

  return localPlan;
}

export async function deleteSubscriptionPlan(planId: string, tenantId: string, planName?: string): Promise<void> {
  if (planName) {
    addDeletedPlanName(tenantId, planName);
  }

  // 1. Remove ou desativa no Supabase
  try {
    await supabase
      .from('subscription_plans')
      .update({ is_active: false })
      .eq('id', planId)
      .eq('tenant_id', tenantId);
  } catch (err) {
    console.warn('Aviso ao desativar plano no Supabase:', err);
  }

  // 2. Remove do localStorage
  try {
    const raw = localStorage.getItem(`subscription_plans_${tenantId}`);
    if (raw) {
      const existing: SubscriptionPlan[] = JSON.parse(raw);
      const updated = existing.filter((p) => p.id !== planId && (planName ? p.name !== planName : true));
      localStorage.setItem(`subscription_plans_${tenantId}`, JSON.stringify(updated));
    }
  } catch {}
}

export async function fetchClientSubscriptions(tenantId?: string): Promise<ClientSubscription[]> {
  if (!tenantId) return [];

  let dbSubs: ClientSubscription[] = [];

  // 1. Tenta carregar do Supabase
  try {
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

    if (!error && data && data.length > 0) {
      dbSubs = data.map((row: any) => {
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
          startDate: row.start_date || 'Hoje',
          nextBillingDate: row.next_billing_date || 'Em 30 dias',
          sessionsUsed: Number(row.sessions_used) || 0,
          sessionsTotal: Number(plan.max_sessions_per_month) || 4,
        };
      });
    }
  } catch (err) {
    console.warn('Aviso ao buscar assinaturas do Supabase:', err);
  }

  // 2. Carrega do localStorage
  let localSubs: ClientSubscription[] = [];
  try {
    const local = localStorage.getItem(`client_subscriptions_${tenantId}`);
    if (local) {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed)) localSubs = parsed;
    }
  } catch {}

  // 3. Mescla inteligente: mantém todos os assinantes locais que ainda não estão no banco
  const combinedMap = new Map<string, ClientSubscription>();
  dbSubs.forEach((s) => combinedMap.set(s.id, s));
  localSubs.forEach((s) => {
    // Se não tiver pelo ID exato ou pelo cliente + plano
    const already = Array.from(combinedMap.values()).some(
      (existing) => existing.id === s.id || (existing.clientName === s.clientName && existing.planName === s.planName)
    );
    if (!already) {
      combinedMap.set(s.id, s);
    }
  });

  const finalSubs = Array.from(combinedMap.values());
  try {
    localStorage.setItem(`client_subscriptions_${tenantId}`, JSON.stringify(finalSubs));
  } catch {}

  return finalSubs;
}

export async function createClientSubscription(
  sub: Omit<ClientSubscription, 'id'>,
  tenantId: string
): Promise<ClientSubscription> {
  const tempId = `sub-${Date.now()}`;
  let finalPlanId = sub.planId;
  let finalClientId = sub.clientId;

  const isUuid = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

  // 1. Garantir que planId seja UUID no Supabase
  if (!isUuid(finalPlanId) && isUuid(tenantId)) {
    try {
      // Tenta achar plano no banco pelo nome
      const { data: foundPlans } = await supabase
        .from('subscription_plans')
        .select('id')
        .eq('tenant_id', tenantId)
        .eq('name', sub.planName)
        .limit(1);

      if (foundPlans && foundPlans.length > 0) {
        finalPlanId = foundPlans[0].id;
      } else {
        // Se não achar, insere o plano para obter UUID
        const { data: newPlanRow } = await supabase
          .from('subscription_plans')
          .insert({
            tenant_id: tenantId,
            name: sub.planName,
            category: 'Clube Recorrente',
            price: sub.price,
            interval: 'mensal',
            included_services: [],
            max_sessions_per_month: sub.sessionsTotal || 4,
            is_active: true,
          })
          .select('id')
          .single();

        if (newPlanRow) {
          finalPlanId = newPlanRow.id;
        }
      }
    } catch (e) {
      // fallback
    }
  }

  // 2. Garantir que clientId seja UUID no Supabase
  if (!isUuid(finalClientId) && isUuid(tenantId) && sub.clientName) {
    try {
      // Tenta achar cliente pelo nome ou telefone
      const { data: foundClients } = await supabase
        .from('clients')
        .select('id')
        .eq('tenant_id', tenantId)
        .ilike('name', sub.clientName)
        .limit(1);

      if (foundClients && foundClients.length > 0) {
        finalClientId = foundClients[0].id;
      } else {
        // Se não achar, cadastra o cliente no banco
        const { data: newClientRow } = await supabase
          .from('clients')
          .insert({
            tenant_id: tenantId,
            name: sub.clientName,
            phone: sub.clientPhone,
            status: 'Ativo',
          })
          .select('id')
          .single();

        if (newClientRow) {
          finalClientId = newClientRow.id;
        }
      }
    } catch (e) {
      // fallback
    }
  }

  const localSub: ClientSubscription = {
    ...sub,
    id: tempId,
    planId: finalPlanId,
    clientId: finalClientId,
  };

  // 3. Salva no Supabase se ambos os IDs forem válidos
  if (isUuid(tenantId) && isUuid(finalClientId) && isUuid(finalPlanId)) {
    try {
      const payload = {
        tenant_id: tenantId,
        client_id: finalClientId,
        plan_id: finalPlanId,
        status: sub.status,
        payment_method: sub.paymentMethod,
        sessions_used: sub.sessionsUsed || 0,
        next_billing_date: sub.nextBillingDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      };

      const { data, error } = await supabase
        .from('client_subscriptions')
        .insert(payload)
        .select()
        .single();

      if (!error && data) {
        localSub.id = data.id;
      }
    } catch (err) {
      console.warn('Aviso ao persistir assinatura no Supabase:', err);
    }
  }

  // 4. Persiste imediatamente no localStorage
  try {
    const raw = localStorage.getItem(`client_subscriptions_${tenantId}`);
    const existing: ClientSubscription[] = raw ? JSON.parse(raw) : [];
    const updated = [localSub, ...existing.filter((s) => s.id !== localSub.id)];
    localStorage.setItem(`client_subscriptions_${tenantId}`, JSON.stringify(updated));
  } catch (err) {}

  return localSub;
}

export async function updateClientSubscriptionSession(
  subId: string,
  newSessionsUsed: number,
  tenantId: string
): Promise<void> {
  const isUuid = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
  if (isUuid(subId)) {
    try {
      await supabase
        .from('client_subscriptions')
        .update({ sessions_used: newSessionsUsed })
        .eq('id', subId);
    } catch {}
  }

  try {
    const raw = localStorage.getItem(`client_subscriptions_${tenantId}`);
    if (raw) {
      const existing: ClientSubscription[] = JSON.parse(raw);
      const updated = existing.map((s) => (s.id === subId ? { ...s, sessionsUsed: newSessionsUsed } : s));
      localStorage.setItem(`client_subscriptions_${tenantId}`, JSON.stringify(updated));
    }
  } catch {}
}
