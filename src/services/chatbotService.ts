import { supabase } from '../lib/supabase';
import { ChatbotFlowConfig, ChatbotNode } from '../types';

export async function fetchChatbotFlowFromSupabase(tenantId: string): Promise<ChatbotFlowConfig | null> {
  if (!tenantId) return null;

  const { data, error } = await supabase
    .from('chatbot_flows')
    .select('*')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (error) {
    console.error('Erro ao buscar fluxo do chatbot:', error);
    throw new Error(error.message || 'Erro ao carregar fluxo do chatbot.');
  }

  if (!data) return null;

  return {
    enabled: Boolean(data.enabled),
    botName: data.bot_name || 'Assistente Virtual',
    simulatedConversationsCount: 0,
    fallbackMessage:
      data.fallback_message ||
      'Desculpe, não entendi essa opção. Por favor, escolha uma das opções do menu ou digite "atendente".',
    humanHandoffPhone: data.human_handoff_phone || '',
    nodes: Array.isArray(data.nodes) ? (data.nodes as unknown as ChatbotNode[]) : [],
  };
}

export async function upsertChatbotFlowInSupabase(
  tenantId: string,
  config: ChatbotFlowConfig
): Promise<ChatbotFlowConfig> {
  const { data, error } = await supabase
    .from('chatbot_flows')
    .upsert(
      {
        tenant_id: tenantId,
        enabled: Boolean(config.enabled),
        bot_name: config.botName?.trim() || 'Assistente Virtual',
        fallback_message: config.fallbackMessage || '',
        human_handoff_phone: config.humanHandoffPhone || '',
        nodes: (config.nodes || []) as any,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'tenant_id' }
    )
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao salvar fluxo do chatbot:', error);
    throw new Error(error?.message || 'Não foi possível salvar o fluxo do chatbot no banco de dados.');
  }

  return {
    enabled: Boolean(data.enabled),
    botName: data.bot_name || 'Assistente Virtual',
    simulatedConversationsCount: 0,
    fallbackMessage: data.fallback_message || '',
    humanHandoffPhone: data.human_handoff_phone || '',
    nodes: Array.isArray(data.nodes) ? (data.nodes as unknown as ChatbotNode[]) : [],
  };
}
