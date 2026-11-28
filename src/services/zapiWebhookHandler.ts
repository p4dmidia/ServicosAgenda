import { processChatbotMessage, createDefaultFlow } from './chatbotEngine';
import { sendZapiTextMessage, getDefaultZapiConfig } from './zapiService';
import { ChatbotFlowConfig } from '../types';

export interface ZapiIncomingPayload {
  phone?: string;
  senderPhone?: string;
  text?: {
    message?: string;
  };
  body?: string;
  message?: string;
  fromMe?: boolean;
  isGroup?: boolean;
  type?: string;
  instanceId?: string;
  buttonReply?: {
    id?: string;
    text?: string;
  };
  listReply?: {
    id?: string;
    title?: string;
  };
}

/**
 * Processa a requisição recebida via Webhook da Z-API
 */
export async function handleZapiWebhookPayload(
  payload: ZapiIncomingPayload,
  tenantIdOrSlug?: string,
  hostOrigin: string = 'https://servicosagenda.com.br'
): Promise<{
  success: boolean;
  action: 'replied' | 'ignored' | 'error';
  reply?: string;
  error?: string;
}> {
  try {
    // 1. Ignora mensagens enviadas por nós mesmos (evita loop infinito)
    if (payload.fromMe === true || (payload as any).fromMe === 'true') {
      return { success: true, action: 'ignored', error: 'Ignorado: mensagem enviada pelo próprio número (fromMe).' };
    }

    // 2. Ignora mensagens enviadas em grupos de WhatsApp
    if (payload.isGroup === true || (payload as any).isGroup === 'true') {
      return { success: true, action: 'ignored', error: 'Ignorado: mensagem de grupo (isGroup).' };
    }

    // 3. Extrai o número do telefone do cliente
    const rawPhone = 
      payload.phone || 
      payload.senderPhone || 
      (payload as any).sender || 
      (payload as any).chatId?.replace?.(/@.*$/, '') ||
      (payload as any).participantPhone;

    if (!rawPhone) {
      return { success: false, action: 'ignored', error: 'Telefone do remetente não encontrado no payload da Z-API.' };
    }

    // 4. Extrai o texto da mensagem
    let textMessage = 
      payload.text?.message || 
      (typeof payload.text === 'string' ? payload.text : '') ||
      payload.body || 
      payload.message || 
      payload.buttonReply?.text || 
      payload.buttonReply?.id ||
      payload.listReply?.title || 
      payload.listReply?.id ||
      (payload as any).caption ||
      '';

    textMessage = (textMessage || '').trim();
    if (!textMessage) {
      return { success: false, action: 'ignored', error: 'Mensagem sem conteúdo textual legível.' };
    }

    // 5. Busca dados da empresa (Tenant)
    let tenantName = 'Nossa Empresa';
    let tenantSlug = 'empresa';
    let tenantAddress = '';
    let tenantHours = 'Segunda a Sábado das 08h às 19h';
    let flowConfig: ChatbotFlowConfig | null = null;
    let zapiCustomConfig: any = null;

    try {
      const metaEnv = typeof process !== 'undefined' ? (process.env as any) : ((import.meta as any)?.env || {});
      const supabaseUrl = metaEnv.VITE_SUPABASE_URL || 'https://kveppbflpyjlyochixjt.supabase.co';
      const supabaseKey = metaEnv.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2ZXBwYmZscHlqbHlvY2hpeGp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg4NjIxMzQsImV4cCI6MjEwNDQzODEzNH0.MRYSGGsiKXmZW2KaO5PEmDxHM-iqQRoAesyrndaJzqg';

      let queryUrl = `${supabaseUrl}/rest/v1/public_tenant_info?select=*`;
      if (tenantIdOrSlug) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantIdOrSlug);
        if (isUuid) {
          queryUrl += `&id=eq.${tenantIdOrSlug}`;
        } else {
          queryUrl += `&slug=eq.${tenantIdOrSlug}`;
        }
      } else {
        queryUrl += `&order=name.asc&limit=1`;
      }

      const res = await fetch(queryUrl, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
      });

      if (res.ok) {
        const rows = await res.json();
        const tenant = rows?.[0];
        if (tenant) {
          tenantName = tenant.name || tenantName;
          tenantSlug = tenant.slug || tenantSlug;
          const settings = tenant.settings || {};
          tenantAddress = tenant.address || settings.address || tenantAddress;
          tenantHours = settings.businessHours 
            ? `${settings.businessHours.open} às ${settings.businessHours.close}` 
            : tenantHours;

          flowConfig = settings.chatbot_flow || settings.chatbotFlow || null;

          if (settings.zapiInstanceId && settings.zapiToken) {
            zapiCustomConfig = {
              instanceId: settings.zapiInstanceId,
              token: settings.zapiToken,
              clientToken: settings.zapiClientToken,
            };
          }
        }
      }
    } catch (dbErr) {
      console.warn('Erro ao carregar tenant do banco, utilizando dados padrão:', dbErr);
    }

    // Se o tenant ainda não configurou um fluxo próprio, utiliza o modelo padrão genérico
    if (!flowConfig || !flowConfig.nodes || flowConfig.nodes.length === 0) {
      flowConfig = createDefaultFlow(tenantName, tenantSlug, hostOrigin);
    }

    // 6. Processa a mensagem pelo Motor do Chatbot
    const processResult = processChatbotMessage({
      phone: rawPhone,
      incomingText: textMessage,
      flowConfig,
      tenantInfo: {
        id: tenantIdOrSlug || 'default',
        name: tenantName,
        slug: tenantSlug,
        address: tenantAddress,
        businessHours: tenantHours,
        hostOrigin,
      },
    });

    if (!processResult.shouldReply || !processResult.replyText) {
      return {
        success: true,
        action: 'ignored',
        error: processResult.isHumanHandoff ? 'Conversa em atendimento humano.' : 'Nenhuma resposta configurada para esta etapa.',
      };
    }

    // 7. Envia a resposta de volta ao WhatsApp do cliente via Z-API
    const sendResult = await sendZapiTextMessage({
      phone: rawPhone,
      message: processResult.replyText,
      config: zapiCustomConfig || getDefaultZapiConfig(),
    });

    if (!sendResult.success) {
      return {
        success: false,
        action: 'error',
        error: `Falha ao enviar resposta para o cliente: ${sendResult.error}`,
      };
    }

    return {
      success: true,
      action: 'replied',
      reply: processResult.replyText,
    };
  } catch (err: any) {
    return {
      success: false,
      action: 'error',
      error: err?.message || 'Erro inesperado no webhook do chatbot.',
    };
  }
}
