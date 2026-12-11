import { supabase } from '../lib/supabase';
import { Tenant } from '../types';
import { Database } from '../types/database.types';

export function mapDbTenantToAppTenant(row: any): Tenant {
  const settings = row.settings || {};
  const isBarber = (row.segment === 'barbearia') || (row.name?.toLowerCase().includes('barber')) || (settings.segment === 'barbearia');
  
  const computedTrialEndsAt =
    row.trial_ends_at ||
    (row.created_at
      ? new Date(new Date(row.created_at).getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
      : undefined);

  return {
    id: row.id,
    name: row.name || settings.companyName || 'Empresa Sem Nome',
    slug: row.slug || settings.slug || '',
    type: (row.segment || settings.segment || (isBarber ? 'barbearia' : 'clinica')) as Tenant['type'],
    status: (row.status || 'ativo') as Tenant['status'],
    plan: (row.plan || 'Bronze') as Tenant['plan'],
    subscriptionStatus: (row.subscription_status || undefined) as Tenant['subscriptionStatus'],
    trialEndsAt: computedTrialEndsAt,
    subscriptionExpiresAt: row.subscription_expires_at || undefined,
    currentPlan: (row.current_plan || undefined) as Tenant['currentPlan'],
    monthlyFee: Number(row.monthly_fee) || 0,
    ownerName: row.owner_name || settings.owner_name || settings.ownerName || '',
    ownerEmail: row.owner_email || settings.owner_email || settings.ownerEmail || '',
    ownerPhone: row.owner_phone || settings.whatsapp || settings.owner_phone || settings.ownerPhone || '',
    address: row.address || settings.address || '',
    logo: row.logo_url || settings.logo_url || settings.logo || undefined,
    webhookToken: row.webhook_token || undefined,
    createdAt: row.created_at ? new Date(row.created_at).toLocaleDateString('pt-BR') : new Date().toLocaleDateString('pt-BR'),
    activeProfessionalsCount: 0,
    activeAppointmentsCount: 0,
    settings: {
      ...settings,
      allowSignalBooking: settings.allow_signal_booking ?? settings.allowSignalBooking ?? false,
      signalAmount: Number(settings.signal_amount ?? settings.signalAmount ?? 0),
      defaultPricingMode: (settings.default_pricing_mode ?? settings.defaultPricingMode ?? 'fixed') as 'fixed' | 'consultation',
      defaultConsultationModalities: Array.isArray(settings.default_consultation_modalities ?? settings.defaultConsultationModalities)
        ? (settings.default_consultation_modalities ?? settings.defaultConsultationModalities)
        : ['presencial', 'online'],
      defaultMeetingUrl: settings.default_meeting_url ?? settings.defaultMeetingUrl ?? '',
      depositType: settings.deposit_type ?? settings.depositType ?? 'percentage',
      depositPercentage: Number(settings.deposit_percentage ?? settings.depositPercentage ?? 30),
      depositFixedAmount: Number(settings.deposit_fixed_amount ?? settings.depositFixedAmount ?? (isBarber ? 25 : 40)),
      depositGateway: settings.deposit_gateway ?? settings.depositGateway ?? 'pix_manual',
      depositPixKey: settings.deposit_pix_key ?? settings.depositPixKey ?? settings.pix_key ?? settings.pixKey ?? '',
      depositPixKeyType: settings.deposit_pix_key_type ?? settings.depositPixKeyType ?? 'telefone',
      depositPixMerchantName: settings.deposit_pix_merchant_name ?? settings.depositPixMerchantName ?? row.name ?? '',
      depositPixMerchantCity: settings.deposit_pix_merchant_city ?? settings.depositPixMerchantCity ?? 'BRASIL',
      depositMercadoPagoAccessToken: settings.deposit_mercadopago_access_token ?? settings.depositMercadoPagoAccessToken ?? '',
      depositMercadoPagoPublicKey: settings.deposit_mercadopago_public_key ?? settings.depositMercadoPagoPublicKey ?? '',
      depositAsaasApiKey: settings.deposit_asaas_api_key ?? settings.depositAsaasApiKey ?? '',
      depositAsaasEnvironment: settings.deposit_asaas_environment ?? settings.depositAsaasEnvironment ?? 'production',
      depositEfiClientId: settings.deposit_efi_client_id ?? settings.depositEfiClientId ?? '',
      depositEfiClientSecret: settings.deposit_efi_client_secret ?? settings.depositEfiClientSecret ?? '',
      depositEfiPixKey: settings.deposit_efi_pix_key ?? settings.depositEfiPixKey ?? '',
      depositStripePublishableKey: settings.deposit_stripe_publishable_key ?? settings.depositStripePublishableKey ?? '',
      depositStripeSecretKey: settings.deposit_stripe_secret_key ?? settings.depositStripeSecretKey ?? '',
      depositInstructions: settings.deposit_instructions ?? settings.depositInstructions ?? 'O sinal garante a sua reserva exclusiva de horário e é abatido do valor total no momento do atendimento.',
      primaryColor: settings.primary_color ?? settings.primaryColor ?? (isBarber ? '#d97706' : '#7c3aed'),
      secondaryColor: settings.secondary_color ?? settings.secondaryColor,
      reminderHoursBefore: Array.isArray(settings.reminder_hours_before) 
        ? settings.reminder_hours_before 
        : (typeof settings.reminder_hours_before === 'string' 
            ? settings.reminder_hours_before.split(' ').map(Number) 
            : [24, 2]),
      segment: (row.segment || settings.segment || (isBarber ? 'barbearia' : 'clinica')) as any,
      businessHours: settings.business_hours ?? settings.businessHours ?? { open: '08:00', close: '19:00' },
      intervalMinutes: Number(settings.interval_minutes ?? settings.intervalMinutes ?? 15),
      minAdvanceHours: Number(settings.min_advance_hours ?? settings.minAdvanceHours ?? 2),
      workDays: settings.work_days ?? settings.workDays ?? ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'],
      notifications: settings.notifications ?? {
        reminder24h: true,
        reminder2h: true,
        npsReview: true,
        reactivationAlert: true,
      },
      pixKey: settings.pix_key ?? settings.pixKey ?? '',
      coverImage: settings.cover_image ?? settings.coverImage,
      instagram: settings.instagram ?? settings.instagram,
      whatsapp: settings.whatsapp ?? settings.whatsapp,
      description: settings.description ?? settings.description,
      loyaltyConfig: settings.loyalty_config ?? settings.loyaltyConfig ?? settings.loyalty,
      loyaltyAdjustments: settings.loyalty_adjustments ?? settings.loyaltyAdjustments,
      professionalSchedules: settings.professional_schedules ?? settings.professionalSchedules,
      professionalPixSettings: settings.professional_pix_settings ?? settings.professionalPixSettings,
      campaigns: settings.campaigns || undefined,
      coupons: settings.coupons || undefined,
      chatbotFlow: settings.chatbot_flow ?? settings.chatbotFlow ?? undefined,
    },
  };
}

export async function fetchTenantsFromSupabase(): Promise<Tenant[]> {
  let rows: any[] = [];

  // 1. Try querying tenants table
  const { data, error } = await supabase
    .from('tenants')
    .select('*')
    .order('created_at', { ascending: false });

  if (data && data.length > 0) {
    rows = data;
  } else {
    // 2. If restricted by RLS for anon role, query the public view
    const { data: viewData } = await supabase
      .from('public_tenant_info')
      .select('*');

    if (viewData && viewData.length > 0) {
      rows = viewData;
    }
  }

  if (rows.length === 0) {
    return [];
  }

  // Fetch count of professionals and appointments for each tenant
  const tenants = await Promise.all(
    rows.map(async (row) => {
      const tenant = mapDbTenantToAppTenant(row);
      try {
        const [profRes, aptRes] = await Promise.all([
          supabase.from('professionals').select('id', { count: 'exact', head: true }).eq('tenant_id', row.id),
          supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('tenant_id', row.id),
        ]);
        tenant.activeProfessionalsCount = profRes.count || 0;
        tenant.activeAppointmentsCount = aptRes.count || 0;
      } catch (err) {
        // Non-critical, ignore count failures
      }
      return tenant;
    })
  );

  return tenants;
}

export async function fetchTenantBySlugFromSupabase(slug: string): Promise<Tenant | null> {
  const normalized = (slug || '').toLowerCase().trim();
  if (!normalized) return null;

  // 1. Consulta direta na tabela tenants por slug exato
  try {
    const { data, error } = await supabase
      .from('tenants')
      .select('*')
      .eq('slug', normalized)
      .maybeSingle();

    if (!error && data) {
      return mapDbTenantToAppTenant(data);
    }
  } catch (err) {
    // ignore
  }

  // 2. Consulta direta na tabela tenants por slug base ou prefixo
  try {
    const baseSlug = normalized.replace(/-\d+$/, '');
    const { data: listData, error: listErr } = await supabase
      .from('tenants')
      .select('*')
      .or(`slug.eq.${normalized},slug.eq.${baseSlug},slug.ilike.${baseSlug}%`)
      .limit(1);

    if (!listErr && listData && listData.length > 0) {
      return mapDbTenantToAppTenant(listData[0]);
    }
  } catch (err) {
    // ignore
  }

  // 3. Consulta na view pública public_tenant_info
  try {
    const { data: viewData, error: viewErr } = await supabase
      .from('public_tenant_info')
      .select('*')
      .eq('slug', normalized)
      .maybeSingle();

    if (!viewErr && viewData) {
      return mapDbTenantToAppTenant(viewData);
    }
  } catch (err) {
    // ignore
  }

  return null;
}

export async function createTenantInSupabase(
  tenantData: Omit<Tenant, 'id' | 'createdAt' | 'activeAppointmentsCount' | 'activeProfessionalsCount'>
): Promise<Tenant> {
  const payload = {
    name: tenantData.name,
    slug: tenantData.slug,
    segment: tenantData.type,
    status: tenantData.status,
    plan: tenantData.plan,
    monthly_fee: tenantData.monthlyFee,
    owner_name: tenantData.ownerName,
    owner_email: tenantData.ownerEmail,
    owner_phone: tenantData.ownerPhone,
    address: tenantData.address,
    logo_url: tenantData.logo || null,
    settings: {
      allow_signal_booking: tenantData.settings?.allowSignalBooking ?? false,
      signal_amount: tenantData.settings?.signalAmount ?? 0,
      primary_color: tenantData.settings?.primaryColor ?? '#7c3aed',
      reminder_hours_before: tenantData.settings?.reminderHoursBefore ?? [24, 2],
    },
  };

  const { data, error } = await supabase
    .from('tenants')
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('Erro ao criar tenant no Supabase:', error);
    throw error;
  }

  return mapDbTenantToAppTenant(data);
}

/**
 * Provisions a complete company tenant in Supabase via the SECURITY DEFINER RPC
 * `register_new_company`, which atomically creates the tenant, links the owner in
 * `tenant_members`, and upserts `profiles`. Propagates real errors to the caller.
 */
export async function provisionNewCompanyTenant(params: {
  userId?: string;
  businessName: string;
  segment: string;
  ownerName: string;
  ownerEmail?: string;
  ownerPhone?: string | null;
}): Promise<Tenant> {
  const { data, error } = await supabase.rpc('register_new_company', {
    p_business_name: params.businessName,
    p_segment: params.segment || 'outro',
    p_owner_name: params.ownerName,
    p_owner_phone: params.ownerPhone?.trim() || null,
  });

  if (error) {
    console.error('Erro ao registrar empresa via RPC register_new_company:', error);
    throw new Error(error.message || 'Não foi possível cadastrar a empresa. Tente novamente.');
  }

  if (!data) {
    throw new Error('O servidor não retornou os dados da empresa cadastrada.');
  }

  return mapDbTenantToAppTenant(data);
}

export async function updateTenantInSupabase(id: string, updates: Partial<Tenant>): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;

  // Try fetching current row first to merge settings accurately
  let existingSettings: any = {};
  let existingRow: any = null;

  try {
    const { data } = await supabase
      .from('tenants')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (data) {
      existingRow = data;
      existingSettings = (data.settings as any) || {};
    }
  } catch (e) {
    // Ignore read error
  }

  const mergedSettings = updates.settings ? {
    ...existingSettings,
    ...(updates.settings || {}),
    allow_signal_booking: updates.settings.allowSignalBooking ?? existingSettings.allow_signal_booking ?? false,
    signal_amount: updates.settings.signalAmount ?? existingSettings.signal_amount ?? 0,
    default_pricing_mode: updates.settings.defaultPricingMode ?? existingSettings.default_pricing_mode ?? 'fixed',
    default_consultation_modalities: updates.settings.defaultConsultationModalities ?? existingSettings.default_consultation_modalities ?? ['presencial', 'online'],
    default_meeting_url: updates.settings.defaultMeetingUrl ?? existingSettings.default_meeting_url ?? '',
    deposit_type: updates.settings.depositType ?? existingSettings.deposit_type ?? 'percentage',
    deposit_percentage: updates.settings.depositPercentage ?? existingSettings.deposit_percentage ?? 30,
    deposit_fixed_amount: updates.settings.depositFixedAmount ?? existingSettings.deposit_fixed_amount ?? 0,
    deposit_gateway: updates.settings.depositGateway ?? existingSettings.deposit_gateway ?? 'pix_manual',
    deposit_pix_key: updates.settings.depositPixKey ?? existingSettings.deposit_pix_key ?? '',
    deposit_pix_key_type: updates.settings.depositPixKeyType ?? existingSettings.deposit_pix_key_type ?? 'telefone',
    deposit_pix_merchant_name: updates.settings.depositPixMerchantName ?? existingSettings.deposit_pix_merchant_name ?? '',
    deposit_pix_merchant_city: updates.settings.depositPixMerchantCity ?? existingSettings.deposit_pix_merchant_city ?? 'BRASIL',
    deposit_mercadopago_access_token: updates.settings.depositMercadoPagoAccessToken ?? existingSettings.deposit_mercadopago_access_token ?? '',
    deposit_mercadopago_public_key: updates.settings.depositMercadoPagoPublicKey ?? existingSettings.deposit_mercadopago_public_key ?? '',
    deposit_asaas_api_key: updates.settings.depositAsaasApiKey ?? existingSettings.deposit_asaas_api_key ?? '',
    deposit_asaas_environment: updates.settings.depositAsaasEnvironment ?? existingSettings.deposit_asaas_environment ?? 'production',
    deposit_efi_client_id: updates.settings.depositEfiClientId ?? existingSettings.deposit_efi_client_id ?? '',
    deposit_efi_client_secret: updates.settings.depositEfiClientSecret ?? existingSettings.deposit_efi_client_secret ?? '',
    deposit_efi_pix_key: updates.settings.depositEfiPixKey ?? existingSettings.deposit_efi_pix_key ?? '',
    deposit_stripe_publishable_key: updates.settings.depositStripePublishableKey ?? existingSettings.deposit_stripe_publishable_key ?? '',
    deposit_stripe_secret_key: updates.settings.depositStripeSecretKey ?? existingSettings.deposit_stripe_secret_key ?? '',
    deposit_instructions: updates.settings.depositInstructions ?? existingSettings.deposit_instructions ?? '',
    primary_color: updates.settings.primaryColor ?? existingSettings.primary_color ?? '#7c3aed',
    secondary_color: updates.settings.secondaryColor ?? existingSettings.secondary_color,
    reminder_hours_before: updates.settings.reminderHoursBefore ?? existingSettings.reminder_hours_before ?? [24, 2],
    business_hours: updates.settings.businessHours ?? existingSettings.business_hours ?? { open: '08:00', close: '19:00' },
    interval_minutes: updates.settings.intervalMinutes ?? existingSettings.interval_minutes ?? 15,
    min_advance_hours: updates.settings.minAdvanceHours ?? existingSettings.min_advance_hours ?? 2,
    work_days: updates.settings.workDays ?? existingSettings.work_days ?? ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'],
    notifications: updates.settings.notifications ?? existingSettings.notifications ?? {
      reminder24h: true,
      reminder2h: true,
      npsReview: true,
      reactivationAlert: true,
    },
    pix_key: updates.settings.pixKey ?? existingSettings.pix_key ?? '',
    cover_image: updates.settings.coverImage ?? existingSettings.cover_image,
    instagram: updates.settings.instagram ?? existingSettings.instagram,
    whatsapp: updates.settings.whatsapp ?? existingSettings.whatsapp,
    description: updates.settings.description ?? existingSettings.description,
    segment: updates.settings.segment ?? existingSettings.segment,
    loyalty_config: updates.settings.loyaltyConfig ?? existingSettings.loyalty_config ?? existingSettings.loyaltyConfig,
    loyalty_adjustments: updates.settings.loyaltyAdjustments ?? existingSettings.loyalty_adjustments ?? existingSettings.loyaltyAdjustments,
    professional_schedules: updates.settings.professionalSchedules ?? existingSettings.professional_schedules ?? existingSettings.professionalSchedules,
    professional_pix_settings: updates.settings.professionalPixSettings ?? existingSettings.professional_pix_settings ?? existingSettings.professionalPixSettings,
    campaigns: updates.settings.campaigns !== undefined ? updates.settings.campaigns : existingSettings.campaigns,
    coupons: updates.settings.coupons !== undefined ? updates.settings.coupons : existingSettings.coupons,
    subscription_plans: updates.settings.subscriptionPlans !== undefined ? updates.settings.subscriptionPlans : existingSettings.subscription_plans,
    client_subscriptions: updates.settings.clientSubscriptions !== undefined ? updates.settings.clientSubscriptions : existingSettings.client_subscriptions,
    afiliados_config: updates.settings.afiliadosConfig !== undefined ? updates.settings.afiliadosConfig : existingSettings.afiliados_config,
    afiliados_list: updates.settings.afiliadosList !== undefined ? updates.settings.afiliadosList : existingSettings.afiliados_list,
    afiliados_leads: updates.settings.afiliadosLeads !== undefined ? updates.settings.afiliadosLeads : existingSettings.afiliados_leads,
    agente_ia_config: updates.settings.agenteIaConfig !== undefined ? updates.settings.agenteIaConfig : existingSettings.agente_ia_config,
    chatbot_flow: updates.settings.chatbotFlow !== undefined ? updates.settings.chatbotFlow : existingSettings.chatbot_flow ?? existingSettings.chatbotFlow,
    chatbotFlow: updates.settings.chatbotFlow !== undefined ? updates.settings.chatbotFlow : existingSettings.chatbotFlow ?? existingSettings.chatbot_flow,
  } : undefined;

  const payload: any = {};
  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.slug !== undefined) payload.slug = updates.slug;
  if (updates.type !== undefined) payload.segment = updates.type;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.plan !== undefined) payload.plan = updates.plan;
  if (updates.monthlyFee !== undefined) payload.monthly_fee = updates.monthlyFee;
  if (updates.ownerName !== undefined) payload.owner_name = updates.ownerName;
  if (updates.ownerEmail !== undefined) payload.owner_email = updates.ownerEmail;
  if (updates.ownerPhone !== undefined) payload.owner_phone = updates.ownerPhone;
  if (updates.address !== undefined) payload.address = updates.address;
  if (updates.logo !== undefined) payload.logo_url = updates.logo;
  if (mergedSettings !== undefined) payload.settings = mergedSettings;

  const { error } = await supabase
    .from('tenants')
    .update(payload)
    .eq('id', id);

  if (error) {
    console.error(`Erro ao atualizar tenant ${id} no Supabase:`, error);
    throw new Error(error.message || 'Não foi possível salvar as alterações da empresa no banco de dados.');
  }
}
