import { supabase } from '../lib/supabase';
import { AfiliadoItem, AfiliadoLead } from '../types';

function mapAffiliate(row: any): AfiliadoItem {
  const d = row.created_at ? new Date(row.created_at) : null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    referralCode: row.referral_code,
    referralLink: row.referral_link,
    commissionPercent: Number(row.commission_percent) || 20,
    totalLeads: Number(row.total_leads) || 0,
    totalConversions: Number(row.total_conversions) || 0,
    totalCommissionEarned: Number(row.total_commission_earned) || 0,
    totalCommissionPaid: Number(row.total_commission_paid) || 0,
    pendingBalance: Number(row.pending_balance) || 0,
    status: (row.status || 'Ativo') as AfiliadoItem['status'],
    pixKey: row.pix_key || '',
    joinedAt: d && !isNaN(d.getTime()) ? d.toLocaleDateString('pt-BR') : 'Hoje',
  };
}

function mapLead(row: any): AfiliadoLead {
  const d = row.created_at ? new Date(row.created_at) : null;
  return {
    id: row.id,
    afiliadoId: row.affiliate_id || '',
    afiliadoName: row.affiliate_name,
    clinicName: row.clinic_name,
    ownerName: row.owner_name,
    planName: row.plan_name,
    monthlyValue: Number(row.monthly_value) || 0,
    commissionValue: Number(row.commission_value) || 0,
    status: (row.status || 'Em Teste') as AfiliadoLead['status'],
    signupDate: d && !isNaN(d.getTime()) ? d.toLocaleDateString('pt-BR') : 'Hoje',
  };
}

export async function fetchAffiliatesFromSupabase(tenantId: string): Promise<AfiliadoItem[]> {
  if (!tenantId) return [];
  const { data, error } = await supabase
    .from('affiliates')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar affiliates:', error);
    throw new Error(error.message || 'Erro ao carregar parceiros afiliados.');
  }
  return (data || []).map(mapAffiliate);
}

export async function createAffiliateInSupabase(
  tenantId: string,
  params: {
    name: string;
    email: string;
    phone?: string;
    referralCode: string;
    referralLink: string;
    commissionPercent: number;
    pixKey?: string;
  }
): Promise<AfiliadoItem> {
  const { data, error } = await supabase
    .from('affiliates')
    .insert({
      tenant_id: tenantId,
      name: params.name.trim(),
      email: params.email.trim(),
      phone: params.phone?.trim() || null,
      referral_code: params.referralCode.trim().toUpperCase(),
      referral_link: params.referralLink,
      commission_percent: params.commissionPercent,
      pix_key: params.pixKey?.trim() || params.email.trim(),
      status: 'Ativo',
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível cadastrar o parceiro no banco de dados.');
  }
  return mapAffiliate(data);
}

export async function settleAffiliatePayoutInSupabase(
  tenantId: string,
  affiliate: AfiliadoItem
): Promise<AfiliadoItem> {
  const newPaid = affiliate.totalCommissionPaid + affiliate.pendingBalance;

  const { data, error } = await supabase
    .from('affiliates')
    .update({
      total_commission_paid: newPaid,
      pending_balance: 0,
    })
    .eq('id', affiliate.id)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível registrar o repasse no banco de dados.');
  }
  return mapAffiliate(data);
}

export async function fetchAffiliateLeadsFromSupabase(tenantId: string): Promise<AfiliadoLead[]> {
  if (!tenantId) return [];
  const { data, error } = await supabase
    .from('affiliate_leads')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar affiliate_leads:', error);
    throw new Error(error.message || 'Erro ao carregar indicações.');
  }
  return (data || []).map(mapLead);
}
