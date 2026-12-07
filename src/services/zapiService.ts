export interface ZapiConfig {
  instanceId: string;
  token: string;
  clientToken?: string;
}

function formatZapiErrorMessage(raw?: string, fallback = 'Erro ao comunicar com a Z-API.'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const lower = raw.toLowerCase();

  if (lower.includes('subscribe to this instance again') || lower.includes('subscription') || lower.includes('expired')) {
    return 'A instância Z-API configurada está com a assinatura ou período de teste expirado no painel da Z-API. Renove a instância em app.z-api.io ou clique em "Ver Credenciais Z-API" para inserir uma instância ativa.';
  }
  if (lower.includes('client-token') || lower.includes('client token')) {
    return 'Client-Token inválido ou não configurado na Z-API. Verifique o Security Token em app.z-api.io e atualize em "Ver Credenciais Z-API".';
  }
  if (lower.includes('instance not found') || lower.includes('invalid token') || lower.includes('unauthorized')) {
    return 'Instância ou Token Z-API inválidos. Confira o Instance ID e o Token em "Ver Credenciais Z-API".';
  }

  return raw;
}

export function getDefaultZapiConfig(): ZapiConfig {
  let envId = '';
  let envToken = '';
  let envClientToken = '';

  try {
    const metaEnv = (import.meta as any).env;
    if (metaEnv) {
      envId = metaEnv.VITE_ZAPI_INSTANCE_ID || '';
      envToken = metaEnv.VITE_ZAPI_TOKEN || '';
      envClientToken = metaEnv.VITE_ZAPI_CLIENT_TOKEN || '';
    }
  } catch (e) {}

  return {
    instanceId: envId,
    token: envToken,
    clientToken: envClientToken,
  };
}

/**
 * Verifica o status da conexão da instância no Z-API
 */
export async function checkZapiStatus(config?: Partial<ZapiConfig>): Promise<{
  connected: boolean;
  phone?: string;
  message?: string;
  raw?: any;
}> {
  const fallback = getDefaultZapiConfig();
  const instanceId = config?.instanceId?.trim() || fallback.instanceId;
  const token = config?.token?.trim() || fallback.token;
  const clientToken = config?.clientToken?.trim() || fallback.clientToken;

  if (!instanceId || !token) {
    return {
      connected: false,
      message: 'Instance ID e Token não configurados.',
    };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientToken) {
      headers['Client-Token'] = clientToken;
    }

    const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${token}/status`, {
      method: 'GET',
      headers,
    });

    const data = await res.json();
    return {
      connected: Boolean(data?.connected),
      phone: data?.phone || data?.smartphone || undefined,
      message: data?.connected
        ? 'Instância Z-API conectada e ativa!'
        : formatZapiErrorMessage(data?.error || data?.message, 'Aguardando conexão / QR Code no Z-API'),
      raw: data,
    };
  } catch (err: any) {

    return {
      connected: false,
      message: err?.message || 'Falha de comunicação com os servidores da Z-API.',
    };
  }
}

/**
 * Envia uma mensagem de texto simples via Z-API
 */
export async function sendZapiTextMessage(params: {
  phone: string;
  message: string;
  config?: Partial<ZapiConfig>;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const fallback = getDefaultZapiConfig();
  const instanceId = params.config?.instanceId?.trim() || fallback.instanceId;
  const token = params.config?.token?.trim() || fallback.token;
  const clientToken = params.config?.clientToken?.trim() || fallback.clientToken;

  let cleanPhone = params.phone.replace(/\D/g, '');
  if (!cleanPhone) {
    return { success: false, error: 'Telefone do destinatário não informado.' };
  }

  if (!cleanPhone.startsWith('55') && (cleanPhone.length === 10 || cleanPhone.length === 11)) {
    cleanPhone = `55${cleanPhone}`;
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientToken) {
      headers['Client-Token'] = clientToken;
    }

    const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${token}/send-text`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: cleanPhone,
        message: params.message,
      }),
    });

    const data = await res.json();
    if (res.ok && (data?.zapiMessageId || data?.id || data?.value)) {
      return {
        success: true,
        messageId: data.zapiMessageId || data.id || 'sent',
      };
    }

    return {
      success: false,
      error: formatZapiErrorMessage(data?.message || data?.error, 'Não foi possível entregar a mensagem via Z-API.'),
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Erro de conexão ao enviar mensagem via Z-API.',
    };
  }
}

/**
 * Atualiza o webhook de mensagens recebidas (on-message-received) no Z-API
 */
export async function updateZapiWebhookReceived(params: {
  webhookUrl: string;
  config?: Partial<ZapiConfig>;
}): Promise<{ success: boolean; message?: string; error?: string }> {
  const fallback = getDefaultZapiConfig();
  const instanceId = params.config?.instanceId?.trim() || fallback.instanceId;
  const token = params.config?.token?.trim() || fallback.token;
  const clientToken = params.config?.clientToken?.trim() || fallback.clientToken;

  if (!instanceId || !token) {
    return { success: false, error: 'Instance ID e Token não configurados.' };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientToken) {
      headers['Client-Token'] = clientToken;
    }

    const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${token}/update-webhook-received`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        value: params.webhookUrl,
      }),
    });

    const data = await res.json();
    if (res.ok) {
      return { success: true, message: 'Webhook atualizado com sucesso no Z-API!' };
    }
    return {
      success: false,
      error: data?.message || data?.error || 'Não foi possível salvar o webhook na Z-API.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Erro de conexão ao atualizar webhook na Z-API.',
    };
  }
}

/**
 * Obtém a imagem do QR Code para conexão direta do WhatsApp da empresa
 */
export async function getZapiQrCode(config?: Partial<ZapiConfig>): Promise<{
  connected: boolean;
  qrCodeImage?: string;
  message?: string;
  error?: string;
}> {
  const fallback = getDefaultZapiConfig();
  const instanceId = config?.instanceId?.trim() || fallback.instanceId;
  const token = config?.token?.trim() || fallback.token;
  const clientToken = config?.clientToken?.trim() || fallback.clientToken;

  if (!instanceId || !token) {
    return {
      connected: false,
      error: 'ID da Instância e Token não configurados.',
    };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientToken) {
      headers['Client-Token'] = clientToken;
    }

    // 1. Verifica se já está conectado
    const statusRes = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${token}/status`, {
      method: 'GET',
      headers,
    });
    const statusData = await statusRes.json();
    if (statusData?.connected) {
      return {
        connected: true,
        message: 'Esta instância já está conectada ao WhatsApp!',
      };
    }

    // 2. Se desconectado, busca a imagem do QR Code
    const qrRes = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${token}/qr-code/image`, {
      method: 'GET',
      headers,
    });

    const qrData = await qrRes.json();
    if (qrData?.connected) {
      return {
        connected: true,
        message: 'Instância conectada!',
      };
    }

    const qrImage = qrData?.value || qrData?.image || (typeof qrData === 'string' ? qrData : null);
    if (qrImage) {
      return {
        connected: false,
        qrCodeImage: qrImage.startsWith('data:') ? qrImage : `data:image/png;base64,${qrImage}`,
      };
    }

    return {
      connected: false,
      error: formatZapiErrorMessage(qrData?.message || qrData?.error, 'Não foi possível gerar o QR Code no momento.'),
    };
  } catch (err: any) {
    return {
      connected: false,
      error: err?.message || 'Erro ao comunicar com a Z-API para gerar o QR Code.',
    };
  }
}

/**
 * Desconecta a sessão do WhatsApp na Z-API para permitir novo pareamento
 */
export async function disconnectZapi(config?: Partial<ZapiConfig>): Promise<{
  success: boolean;
  message?: string;
  error?: string;
}> {
  const fallback = getDefaultZapiConfig();
  const instanceId = config?.instanceId?.trim() || fallback.instanceId;
  const token = config?.token?.trim() || fallback.token;
  const clientToken = config?.clientToken?.trim() || fallback.clientToken;

  if (!instanceId || !token) {
    return { success: false, error: 'Credenciais da Z-API não informadas.' };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (clientToken) {
      headers['Client-Token'] = clientToken;
    }

    const res = await fetch(`https://api.z-api.io/instances/${instanceId}/token/${token}/disconnect`, {
      method: 'GET',
      headers,
    });

    const data = await res.json();
    if (res.ok) {
      return {
        success: true,
        message: 'WhatsApp desconectado com sucesso.',
      };
    }
    return {
      success: false,
      error: data?.message || data?.error || 'Erro ao desconectar instância no WhatsApp.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Falha de conexão ao desconectar WhatsApp.',
    };
  }
}

/**
 * Monta a URL pública da Supabase Edge Function `zapi-webhook` para a empresa,
 * incluindo o token secreto por empresa (?token=...) exigido pela Edge Function.
 * Não contém nenhuma chave no código — lê apenas VITE_SUPABASE_URL do ambiente.
 */
export function getZapiWebhookEdgeFunctionUrl(
  slugOrTenantId: string,
  webhookToken?: string,
  customBaseUrl?: string
): string {
  const envSupabaseUrl =
    ((import.meta as any).env?.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const baseUrl = (customBaseUrl?.trim() || envSupabaseUrl).replace(/\/$/, '');
  const tokenQuery = webhookToken?.trim()
    ? `?token=${encodeURIComponent(webhookToken.trim())}`
    : '';

  if (!baseUrl) {
    return `/functions/v1/zapi-webhook/${encodeURIComponent(slugOrTenantId)}${tokenQuery}`;
  }

  return `${baseUrl}/functions/v1/zapi-webhook/${encodeURIComponent(slugOrTenantId)}${tokenQuery}`;
}

/**
 * Configura automaticamente o webhook exclusivo do tenant em segundo plano
 * apontando para a Supabase Edge Function `zapi-webhook` com token de proteção
 */
export async function autoConfigureTenantWebhook(params: {
  tenantId: string;
  tenantSlug?: string;
  webhookToken?: string;
  config?: Partial<ZapiConfig>;
  webhookBaseUrl?: string;
}): Promise<{ success: boolean; webhookUrl?: string; error?: string }> {
  const targetWebhook = getZapiWebhookEdgeFunctionUrl(
    params.tenantSlug || params.tenantId,
    params.webhookToken,
    params.webhookBaseUrl
  );

  if (!targetWebhook.startsWith('http')) {
    return {
      success: false,
      webhookUrl: targetWebhook,
      error: 'VITE_SUPABASE_URL não configurada no ambiente para montar a URL da Edge Function.',
    };
  }

  const res = await updateZapiWebhookReceived({
    webhookUrl: targetWebhook,
    config: params.config,
  });

  return {
    success: res.success,
    webhookUrl: targetWebhook,
    error: res.error,
  };
}

