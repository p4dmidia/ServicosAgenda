import { supabase } from '../lib/supabase';

export interface MarketingCampaignItem {
  id: string;
  name: string;
  targetSegment: string;
  targetCount: number;
  channel: 'WhatsApp' | 'SMS' | 'E-mail';
  status: 'Ativa' | 'Concluída' | 'Agendada' | 'Pausada';
  messagesSent: number;
  conversions: number;
  revenueGenerated: number;
  date: string;
  templateMessage: string;
}

export interface MarketingCouponItem {
  id: string;
  code: string;
  type: 'percentual' | 'fixo';
  value: number;
  usedCount: number;
  maxUses: number;
  validUntil: string;
  status: 'Ativo' | 'Expirado';
}

function mapCampaign(row: any): MarketingCampaignItem {
  const d = row.created_at ? new Date(row.created_at) : null;
  return {
    id: row.id,
    name: row.name,
    targetSegment: row.target_segment,
    targetCount: Number(row.target_count) || 0,
    channel: (row.channel || 'WhatsApp') as MarketingCampaignItem['channel'],
    status: (row.status || 'Ativa') as MarketingCampaignItem['status'],
    messagesSent: Number(row.messages_sent) || 0,
    conversions: Number(row.conversions) || 0,
    revenueGenerated: Number(row.revenue_generated) || 0,
    date: d && !isNaN(d.getTime()) ? d.toLocaleDateString('pt-BR') : 'Hoje',
    templateMessage: row.template_message || '',
  };
}

function mapCoupon(row: any): MarketingCouponItem {
  return {
    id: row.id,
    code: row.code,
    type: (row.type || 'percentual') as MarketingCouponItem['type'],
    value: Number(row.value) || 0,
    usedCount: Number(row.used_count) || 0,
    maxUses: Number(row.max_uses) || 100,
    validUntil: row.valid_until || '31/12/2026',
    status: (row.status || 'Ativo') as MarketingCouponItem['status'],
  };
}

export async function fetchCampaignsFromSupabase(tenantId: string): Promise<MarketingCampaignItem[]> {
  if (!tenantId) return [];
  const { data, error } = await supabase
    .from('marketing_campaigns')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao carregar marketing_campaigns:', error);
    throw new Error(error.message || 'Erro ao carregar campanhas.');
  }
  return (data || []).map(mapCampaign);
}

export async function createCampaignInSupabase(
  tenantId: string,
  camp: Omit<MarketingCampaignItem, 'id' | 'date'>
): Promise<MarketingCampaignItem> {
  const { data, error } = await supabase
    .from('marketing_campaigns')
    .insert({
      tenant_id: tenantId,
      name: camp.name.trim(),
      target_segment: camp.targetSegment,
      target_count: camp.targetCount,
      channel: camp.channel,
      status: camp.status,
      messages_sent: camp.messagesSent,
      conversions: camp.conversions,
      revenue_generated: camp.revenueGenerated,
      template_message: camp.templateMessage,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível salvar a campanha no banco de dados.');
  }
  return mapCampaign(data);
}

export async function deleteCampaignInSupabase(tenantId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('marketing_campaigns')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) {
    throw new Error(error.message || 'Não foi possível excluir a campanha.');
  }
}

export async function fetchCouponsFromSupabase(tenantId: string): Promise<MarketingCouponItem[]> {
  if (!tenantId) return [];
  const { data, error } = await supabase
    .from('marketing_coupons')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao carregar marketing_coupons:', error);
    throw new Error(error.message || 'Erro ao carregar cupons.');
  }
  return (data || []).map(mapCoupon);
}

export async function createCouponInSupabase(
  tenantId: string,
  coupon: Omit<MarketingCouponItem, 'id'>
): Promise<MarketingCouponItem> {
  const { data, error } = await supabase
    .from('marketing_coupons')
    .insert({
      tenant_id: tenantId,
      code: coupon.code.toUpperCase().replace(/\s+/g, ''),
      type: coupon.type,
      value: coupon.value,
      used_count: coupon.usedCount || 0,
      max_uses: coupon.maxUses || 100,
      valid_until: coupon.validUntil || '31/12/2026',
      status: coupon.status || 'Ativo',
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('Já existe um cupom cadastrado com este código.');
    }
    throw new Error(error.message || 'Não foi possível salvar o cupom no banco de dados.');
  }
  if (!data) throw new Error('Falha ao confirmar criação do cupom.');
  return mapCoupon(data);
}

export async function deleteCouponInSupabase(tenantId: string, id: string): Promise<void> {
  const { error } = await supabase
    .from('marketing_coupons')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) {
    throw new Error(error.message || 'Não foi possível excluir o cupom.');
  }
}
