import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface ChatbotButton {
  id: string;
  label: string;
  targetNodeId: string;
}

interface ChatbotNode {
  id: string;
  type: string;
  title: string;
  content: string;
  triggerKeywords?: string[];
  nextNodeId?: string;
  buttons?: ChatbotButton[];
}

interface ChatbotFlowConfig {
  enabled: boolean;
  botName: string;
  fallbackMessage?: string;
  humanHandoffPhone?: string;
  nodes: ChatbotNode[];
}

interface ChatSession {
  currentNodeId: string;
  updatedAt: number;
  isHumanHandoff?: boolean;
}

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Client-Token, apikey, x-client-info, x-webhook-token',
};

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const sessionsMap = new Map<string, ChatSession>();
const SESSION_TTL_MS = 45 * 60 * 1000;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function normalizeText(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatNodeForWhatsApp(
  node: ChatbotNode,
  tenantInfo: { name: string; slug: string; address: string; businessHours: string; hostOrigin: string }
): string {
  const bookingLink = `${tenantInfo.hostOrigin.replace(/\/$/, '')}/agendar/${tenantInfo.slug || 'empresa'}`;
  let content = (node.content || '')
    .replace(/\{empresa\}/gi, tenantInfo.name)
    .replace(/\{link_agendamento\}/gi, bookingLink)
    .replace(/\{endereco\}/gi, tenantInfo.address || 'Consulte nosso endereço')
    .replace(/\{horario_atendimento\}/gi, tenantInfo.businessHours || 'Segunda a Sábado das 08h às 19h')
    .replace(/\{horarios?\}/gi, tenantInfo.businessHours || 'Segunda a Sábado das 08h às 19h');

  if (node.buttons && node.buttons.length > 0) {
    const optionsText = node.buttons
      .map((btn, index) => {
        const cleanLabel = btn.label.replace(/^\d+[\.\-\)]\s*/, '').trim();
        return `${index + 1}️⃣ ${cleanLabel}`;
      })
      .join('\n');
    content = `${content}\n\n${optionsText}\n\n👉 _Responda com o *número* da opção desejada._`;
  }

  return content.trim();
}

function buildDefaultFlow(tenantName: string): ChatbotFlowConfig {
  return {
    enabled: true,
    botName: 'Assistente Virtual',
    fallbackMessage:
      'Desculpe, não entendi essa opção. Escolha uma das opções do menu ou digite "atendente" para falar com nossa equipe.',
    nodes: [
      {
        id: 'node-trigger',
        type: 'trigger',
        title: 'Início',
        content: 'Gatilho inicial',
        triggerKeywords: ['oi', 'ola', 'olá', 'bom dia', 'boa tarde', 'boa noite', 'agendar', 'horario', 'menu'],
        nextNodeId: 'node-welcome',
      },
      {
        id: 'node-welcome',
        type: 'message',
        title: 'Boas-Vindas',
        content: `Olá! Seja bem-vindo(a) à *${tenantName}*! ✨`,
        nextNodeId: 'node-menu',
      },
      {
        id: 'node-menu',
        type: 'menu',
        title: 'Menu Principal',
        content: 'Como posso te ajudar hoje?',
        buttons: [
          { id: 'btn-1', label: 'Agendar Horário Online', targetNodeId: 'node-booking' },
          { id: 'btn-2', label: 'Endereço & Horários', targetNodeId: 'node-location' },
          { id: 'btn-3', label: 'Falar com Atendente', targetNodeId: 'node-human' },
        ],
      },
      {
        id: 'node-booking',
        type: 'appointment_link',
        title: 'Link de Agendamento',
        content: 'Agende online agora mesmo pelo nosso link oficial:\n👉 {link_agendamento}',
      },
      {
        id: 'node-location',
        type: 'message',
        title: 'Localização',
        content: '📍 *Endereço:* {endereco}\n⏰ *Horário:* {horario_atendimento}',
      },
      {
        id: 'node-human',
        type: 'human_handoff',
        title: 'Atendente',
        content: 'Já notifiquei nossa equipe! Em instantes um atendente humano continuará por aqui. 🙏',
      },
    ],
  };
}

function processMessage(
  sessionKey: string,
  incomingText: string,
  flow: ChatbotFlowConfig,
  tenantInfo: { name: string; slug: string; address: string; businessHours: string; hostOrigin: string }
): { shouldReply: boolean; replyText?: string } {
  if (!flow.enabled || !flow.nodes || flow.nodes.length === 0) {
    return { shouldReply: false };
  }

  const now = Date.now();
  const normalized = normalizeText(incomingText);
  let session = sessionsMap.get(sessionKey);
  if (!session || now - session.updatedAt >= SESSION_TTL_MS) {
    session = { currentNodeId: 'node-trigger', updatedAt: now, isHumanHandoff: false };
    sessionsMap.set(sessionKey, session);
  } else {
    session.updatedAt = now;
  }

  if (['menu', 'inicio', 'voltar', '0'].includes(normalized)) {
    session.isHumanHandoff = false;
    session.currentNodeId = 'node-trigger';
  }

  if (session.isHumanHandoff) {
    return { shouldReply: false };
  }

  const findNode = (id?: string) => (id ? flow.nodes.find((n) => n.id === id) : undefined);

  const collectChain = (startNode: ChatbotNode): string[] => {
    const parts: string[] = [];
    let cursor: ChatbotNode | undefined = startNode;
    let depth = 0;

    while (cursor && depth < 5) {
      depth++;
      if (cursor.type !== 'trigger' && cursor.type !== 'delay') {
        parts.push(formatNodeForWhatsApp(cursor, tenantInfo));
      }
      session!.currentNodeId = cursor.id;

      if (cursor.type === 'human_handoff') {
        session!.isHumanHandoff = true;
        break;
      }

      if (cursor.buttons && cursor.buttons.length > 0) {
        break;
      }

      if (cursor.nextNodeId) {
        cursor = findNode(cursor.nextNodeId);
      } else {
        break;
      }
    }
    return parts;
  };

  // 1. Check current node buttons (by number or text)
  const currentNode = findNode(session.currentNodeId);
  if (currentNode?.buttons && currentNode.buttons.length > 0) {
    const num = parseInt(normalized, 10);
    let chosen: ChatbotButton | undefined;

    if (!isNaN(num) && num >= 1 && num <= currentNode.buttons.length) {
      chosen = currentNode.buttons[num - 1];
    } else {
      chosen = currentNode.buttons.find((b) => {
        const lbl = normalizeText(b.label);
        return lbl.includes(normalized) || normalized.includes(lbl);
      });
    }

    if (chosen && chosen.targetNodeId) {
      const target = findNode(chosen.targetNodeId);
      if (target) {
        const msgs = collectChain(target);
        if (msgs.length > 0) return { shouldReply: true, replyText: msgs.join('\n\n') };
      }
    }
  }

  // 2. Check trigger keywords or first message in session
  const triggerNode =
    flow.nodes.find(
      (n) =>
        n.type === 'trigger' &&
        n.triggerKeywords?.some((k) => normalized.includes(normalizeText(k)))
    ) || (session.currentNodeId === 'node-trigger' ? flow.nodes.find((n) => n.type === 'trigger') : undefined);

  if (triggerNode?.nextNodeId) {
    const nextNode = findNode(triggerNode.nextNodeId);
    if (nextNode) {
      const msgs = collectChain(nextNode);
      if (msgs.length > 0) return { shouldReply: true, replyText: msgs.join('\n\n') };
    }
  }

  // 3. Fallback message + menu
  const menuNode = flow.nodes.find((n) => n.type === 'menu');
  const fallback = flow.fallbackMessage || 'Escolha uma das opções abaixo:';
  const menuText = menuNode ? `\n\n${formatNodeForWhatsApp(menuNode, tenantInfo)}` : '';
  if (menuNode) session.currentNodeId = menuNode.id;

  return { shouldReply: true, replyText: `${fallback}${menuText}`.trim() };
}

function extractTenantIdentifier(url: URL): string | null {
  const fromQuery = url.searchParams.get('slug') || url.searchParams.get('tenantId');
  if (fromQuery && fromQuery.trim()) {
    return fromQuery.trim();
  }

  // Supports /functions/v1/zapi-webhook/<slug-or-id> or /zapi-webhook/<slug-or-id>
  const segments = url.pathname.split('/').filter(Boolean);
  const fnIndex = segments.lastIndexOf('zapi-webhook');
  if (fnIndex >= 0 && segments[fnIndex + 1]) {
    return decodeURIComponent(segments[fnIndex + 1]);
  }

  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const slugParam = extractTenantIdentifier(url);
  const providedToken = (
    url.searchParams.get('token') ||
    req.headers.get('x-webhook-token') ||
    ''
  ).trim();

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      {
        success: false,
        error: 'Variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não disponíveis na Edge Function.',
      },
      500
    );
  }

  if (!slugParam) {
    return jsonResponse(
      { success: false, error: 'Slug ou ID da empresa não informado na URL do webhook.' },
      400
    );
  }

  if (!providedToken) {
    return jsonResponse(
      { success: false, error: 'Token de autenticação do webhook ausente.' },
      401
    );
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugParam);

    let tenantQuery = supabase
      .from('tenants')
      .select('id, name, slug, address, settings, status, webhook_token');
    tenantQuery = isUuid ? tenantQuery.eq('id', slugParam) : tenantQuery.eq('slug', slugParam);

    const { data: tenant, error: tenantErr } = await tenantQuery.maybeSingle();
    if (tenantErr || !tenant || tenant.status !== 'ativo') {
      return jsonResponse({ success: false, error: 'Empresa não encontrada ou inativa.' }, 404);
    }

    const expectedToken = String(tenant.webhook_token || '').trim();
    if (!expectedToken || !timingSafeEqual(providedToken, expectedToken)) {
      return jsonResponse(
        { success: false, error: 'Token de autenticação do webhook inválido.' },
        401
      );
    }

    if (req.method === 'GET') {
      return jsonResponse({
        status: 'online',
        service: 'Serviços Agenda - Z-API WhatsApp Chatbot Webhook (Supabase Edge Function)',
        tenant: tenant.slug,
        authenticated: true,
        timestamp: new Date().toISOString(),
      });
    }

    const rawBody = await req.text();
    const payload = rawBody ? JSON.parse(rawBody) : {};

    if (payload.fromMe === true || payload.fromMe === 'true') {
      return jsonResponse({ success: true, action: 'ignored', reason: 'fromMe' });
    }

    if (payload.isGroup === true || payload.isGroup === 'true') {
      return jsonResponse({ success: true, action: 'ignored', reason: 'isGroup' });
    }

    const rawPhone: string =
      payload.phone ||
      payload.senderPhone ||
      payload.sender ||
      payload.chatId?.replace?.(/@.*$/, '') ||
      payload.participantPhone ||
      '';

    const textMessage: string = (
      payload.text?.message ||
      (typeof payload.text === 'string' ? payload.text : '') ||
      payload.body ||
      payload.message ||
      payload.buttonReply?.text ||
      payload.buttonReply?.id ||
      payload.listReply?.title ||
      payload.listReply?.id ||
      payload.caption ||
      ''
    ).trim();

    if (!rawPhone || !textMessage) {
      return jsonResponse({ success: true, action: 'ignored', reason: 'empty_payload' });
    }

    const settings = (tenant.settings || {}) as Record<string, any>;
    const zapiInstanceId = String(settings.zapiInstanceId || '').trim();
    const zapiToken = String(settings.zapiToken || '').trim();
    const zapiClientToken = String(settings.zapiClientToken || '').trim();

    if (!zapiInstanceId || !zapiToken) {
      return jsonResponse({
        success: false,
        action: 'ignored',
        error: 'Instância Z-API (Instance ID / Token) não configurada para esta empresa.',
      });
    }

    const { data: dbFlow } = await supabase
      .from('chatbot_flows')
      .select('enabled, bot_name, fallback_message, human_handoff_phone, nodes')
      .eq('tenant_id', tenant.id)
      .maybeSingle();

    let flowConfig: ChatbotFlowConfig;
    if (dbFlow && Array.isArray(dbFlow.nodes) && dbFlow.nodes.length > 0) {
      flowConfig = {
        enabled: Boolean(dbFlow.enabled),
        botName: dbFlow.bot_name || 'Assistente Virtual',
        fallbackMessage: dbFlow.fallback_message || undefined,
        humanHandoffPhone: dbFlow.human_handoff_phone || undefined,
        nodes: dbFlow.nodes as unknown as ChatbotNode[],
      };
    } else if (settings.chatbotFlow?.nodes?.length) {
      flowConfig = settings.chatbotFlow as ChatbotFlowConfig;
    } else {
      flowConfig = buildDefaultFlow(tenant.name);
    }

    const hostOrigin =
      Deno.env.get('PUBLIC_APP_URL') ||
      (typeof settings.publicAppUrl === 'string' && settings.publicAppUrl.trim()) ||
      'https://servicosagenda.com.br';

    const hours = settings.businessHours
      ? `${settings.businessHours.open || '08:00'} às ${settings.businessHours.close || '19:00'}`
      : 'Segunda a Sábado das 08h às 19h';

    const cleanPhone = rawPhone.replace(/\D/g, '');
    const result = processMessage(`${tenant.id}:${cleanPhone}`, textMessage, flowConfig, {
      name: tenant.name,
      slug: tenant.slug,
      address: tenant.address || settings.address || '',
      businessHours: hours,
      hostOrigin,
    });

    if (!result.shouldReply || !result.replyText) {
      return jsonResponse({ success: true, action: 'ignored' });
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (zapiClientToken) {
      headers['Client-Token'] = zapiClientToken;
    }

    const targetPhone =
      !cleanPhone.startsWith('55') && (cleanPhone.length === 10 || cleanPhone.length === 11)
        ? `55${cleanPhone}`
        : cleanPhone;

    const zapiRes = await fetch(
      `https://api.z-api.io/instances/${zapiInstanceId}/token/${zapiToken}/send-text`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          phone: targetPhone,
          message: result.replyText,
        }),
      }
    );

    const zapiData = await zapiRes.json().catch(() => ({}));
    const sentOk = zapiRes.ok && Boolean(zapiData?.zapiMessageId || zapiData?.id || zapiData?.value);

    await supabase.from('whatsapp_logs').insert({
      tenant_id: tenant.id,
      client_name: payload.senderName || payload.chatName || 'Cliente WhatsApp',
      client_phone: targetPhone,
      trigger_title: 'Chatbot WhatsApp (Resposta Automática)',
      message_preview: result.replyText.slice(0, 500),
      status: sentOk ? 'enviado' : 'falha',
      provider_message_id: zapiData?.zapiMessageId || zapiData?.id || null,
      error_message: sentOk ? null : zapiData?.error || zapiData?.message || `HTTP ${zapiRes.status}`,
    });

    return jsonResponse({
      success: sentOk,
      action: 'replied',
      messageId: zapiData?.zapiMessageId || zapiData?.id || null,
    });
  } catch (err: any) {
    console.error('[Supabase Edge Function Z-API Webhook Error]', err);
    return jsonResponse(
      {
        success: false,
        error: err?.message || 'Erro interno ao processar webhook Z-API.',
      },
      500
    );
  }
});
