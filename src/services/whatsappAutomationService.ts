import { supabase } from '../lib/supabase';

export interface WhatsappTriggerItem {
  id: string;
  title: string;
  category: 'confirmacao' | 'lembrete' | 'pos' | 'reativacao' | 'sinal';
  timing: string;
  description: string;
  enabled: boolean;
  template: string;
}

export interface WhatsappLogItem {
  id: string;
  clientName: string;
  clientPhone: string;
  triggerTitle: string;
  messagePreview: string;
  status: 'enviado' | 'falha';
  providerMessageId?: string;
  errorMessage?: string;
  createdAt: string;
}

export async function fetchWhatsappTriggersFromSupabase(
  tenantId: string
): Promise<WhatsappTriggerItem[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('whatsapp_triggers')
    .select('*')
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao buscar whatsapp_triggers:', error);
    throw new Error(error.message || 'Erro ao carregar gatilhos do WhatsApp.');
  }

  return (data || []).map((row) => ({
    id: row.trigger_key,
    title: row.title,
    category: row.category as WhatsappTriggerItem['category'],
    timing: row.timing,
    description: row.description || '',
    enabled: Boolean(row.enabled),
    template: row.template,
  }));
}

export async function upsertWhatsappTriggerInSupabase(
  tenantId: string,
  trigger: WhatsappTriggerItem
): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_triggers')
    .upsert(
      {
        tenant_id: tenantId,
        trigger_key: trigger.id,
        title: trigger.title,
        category: trigger.category,
        timing: trigger.timing,
        description: trigger.description || '',
        enabled: Boolean(trigger.enabled),
        template: trigger.template,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id,trigger_key' }
    );

  if (error) {
    console.error('Erro ao salvar gatilho WhatsApp:', error);
    throw new Error(error.message || 'Não foi possível salvar a automação no banco de dados.');
  }
}

export async function fetchWhatsappLogsFromSupabase(
  tenantId: string
): Promise<WhatsappLogItem[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('whatsapp_logs')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    console.error('Erro ao buscar whatsapp_logs:', error);
    throw new Error(error.message || 'Erro ao carregar histórico de disparos WhatsApp.');
  }

  return (data || []).map((row) => {
    const d = row.created_at ? new Date(row.created_at) : null;
    return {
      id: row.id,
      clientName: row.client_name,
      clientPhone: row.client_phone,
      triggerTitle: row.trigger_title,
      messagePreview: row.message_preview || '',
      status: (row.status === 'falha' ? 'falha' : 'enviado') as 'enviado' | 'falha',
      providerMessageId: row.provider_message_id || undefined,
      errorMessage: row.error_message || undefined,
      createdAt:
        d && !isNaN(d.getTime())
          ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
          : 'Agora',
    };
  });
}

export async function createWhatsappLogInSupabase(
  tenantId: string,
  log: {
    clientName: string;
    clientPhone: string;
    triggerTitle: string;
    messagePreview: string;
    status: 'enviado' | 'falha';
    providerMessageId?: string;
    errorMessage?: string;
  }
): Promise<WhatsappLogItem> {
  const { data, error } = await supabase
    .from('whatsapp_logs')
    .insert({
      tenant_id: tenantId,
      client_name: log.clientName,
      client_phone: log.clientPhone,
      trigger_title: log.triggerTitle,
      message_preview: log.messagePreview.slice(0, 500),
      status: log.status,
      provider_message_id: log.providerMessageId || null,
      error_message: log.errorMessage || null,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Erro ao gravar log de disparo WhatsApp.');
  }

  const d = data.created_at ? new Date(data.created_at) : new Date();
  return {
    id: data.id,
    clientName: data.client_name,
    clientPhone: data.client_phone,
    triggerTitle: data.trigger_title,
    messagePreview: data.message_preview || '',
    status: (data.status === 'falha' ? 'falha' : 'enviado') as 'enviado' | 'falha',
    providerMessageId: data.provider_message_id || undefined,
    errorMessage: data.error_message || undefined,
    createdAt: d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
  };
}
