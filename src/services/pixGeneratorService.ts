/**
 * Serviços Agenda - Gerador de Código Pix (Padrão Banco Central / EMV BRCode)
 * e Integração com Mercado Pago para Pagamento de Sinal de Agendamento.
 */

// Cálculo do Checksum CRC16-CCITT (Polinômio 0x1021) conforme especificação do Banco Central
function calculateCRC16(str: string): string {
  let crc = 0xffff;
  const polynomial = 0x1021;

  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ polynomial) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function formatField(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export interface PixPayloadParams {
  pixKey: string;
  merchantName: string;
  merchantCity?: string;
  amount: number;
  txId?: string;
  description?: string;
}

/**
 * Gera o código "PIX Copia e Cola" (BR Code estático/dinâmico padrão Bacen)
 */
export function generatePixCopiaECola(params: PixPayloadParams): string {
  const cleanKey = params.pixKey.trim();
  const cleanName = params.merchantName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .slice(0, 25)
    .toUpperCase();
  const cleanCity = (params.merchantCity || 'BRASIL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .slice(0, 15)
    .toUpperCase();
  const amountStr = params.amount > 0 ? params.amount.toFixed(2) : '';
  const txIdStr = (params.txId || '***').slice(0, 25);

  // Merchant Account Information (ID 26)
  const gui = formatField('00', 'br.gov.bcb.pix');
  const key = formatField('01', cleanKey);
  const desc = params.description ? formatField('02', params.description.slice(0, 40)) : '';
  const merchantAccountInfo = formatField('26', `${gui}${key}${desc}`);

  // Payload Format Indicator (00)
  let raw = formatField('00', '01');

  // Point of Initiation Method (01: 12 = Dinâmico/Único, 11 = Estático)
  raw += formatField('01', '12');

  // Merchant Account Info (26)
  raw += merchantAccountInfo;

  // Merchant Category Code (52: 0000)
  raw += formatField('52', '0000');

  // Transaction Currency (53: 986 = BRL)
  raw += formatField('53', '986');

  // Transaction Amount (54)
  if (amountStr) {
    raw += formatField('54', amountStr);
  }

  // Country Code (58: BR)
  raw += formatField('58', 'BR');

  // Merchant Name (59)
  raw += formatField('59', cleanName || 'ESTABELECIMENTO');

  // Merchant City (60)
  raw += formatField('60', cleanCity || 'SAO PAULO');

  // Additional Data Field Template (62: txId)
  const txIdField = formatField('05', txIdStr);
  raw += formatField('62', txIdField);

  // CRC16 Checksum placeholder (6304)
  const partial = `${raw}6304`;
  const checksum = calculateCRC16(partial);

  return `${partial}${checksum}`;
}

/**
 * Gera URL de imagem do QR Code usando API pública de rendering
 */
export function getPixQrCodeImageUrl(copiaECola: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(copiaECola)}`;
}

/**
 * Gera Cobrança Pix dinâmica via Mercado Pago da Empresa (Opção A)
 */
export async function createMercadoPagoPixCharge(params: {
  accessToken: string;
  amount: number;
  description: string;
  payerEmail: string;
  payerName: string;
  payerPhone?: string;
}): Promise<{
  success: boolean;
  paymentId?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  error?: string;
}> {
  try {
    const cleanPhone = (params.payerPhone || '').replace(/\D/g, '');
    const areaCode = cleanPhone.slice(0, 2) || '11';
    const phoneNumber = cleanPhone.slice(2) || '999999999';

    const body = {
      transaction_amount: Number(params.amount.toFixed(2)),
      description: params.description,
      payment_method_id: 'pix',
      payer: {
        email: params.payerEmail || 'cliente@servicosagenda.com',
        first_name: params.payerName.split(' ')[0] || 'Cliente',
        last_name: params.payerName.split(' ').slice(1).join(' ') || 'Agenda',
        phone: {
          area_code: areaCode,
          number: phoneNumber,
        },
      },
    };

    const res = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken.trim()}`,
        'X-Idempotency-Key': `${Date.now()}-${Math.random()}`,
      },
      body: JSON.stringify(body),
    });

    const data = await res.json();

    if (res.ok && data?.point_of_interaction?.transaction_data) {
      const txData = data.point_of_interaction.transaction_data;
      return {
        success: true,
        paymentId: String(data.id),
        qrCode: txData.qr_code,
        qrCodeBase64: txData.qr_code_base64,
        ticketUrl: txData.ticket_url,
      };
    }

    return {
      success: false,
      error: data?.message || data?.cause?.[0]?.description || 'Erro ao gerar Pix no Mercado Pago.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Falha de conexão com a API do Mercado Pago.',
    };
  }
}

/**
 * Valida o formato da Chave Pix com base no tipo
 */
export function validatePixKey(
  type: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria',
  key: string
): { valid: boolean; message?: string } {
  const clean = key.trim();
  if (!clean) {
    return { valid: false, message: 'Por favor, informe a chave Pix.' };
  }

  if (type === 'cpf') {
    const numbers = clean.replace(/\D/g, '');
    if (numbers.length !== 11) {
      return { valid: false, message: 'CPF deve conter exatamente 11 dígitos numéricos.' };
    }
  } else if (type === 'cnpj') {
    const numbers = clean.replace(/\D/g, '');
    if (numbers.length !== 14) {
      return { valid: false, message: 'CNPJ deve conter exatamente 14 dígitos numéricos.' };
    }
  } else if (type === 'email') {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(clean)) {
      return { valid: false, message: 'Informe um endereço de e-mail válido (ex: financeiro@empresa.com).' };
    }
  } else if (type === 'telefone') {
    const numbers = clean.replace(/\D/g, '');
    if (numbers.length < 10 || numbers.length > 13) {
      return { valid: false, message: 'Celular deve conter DDD e número válido (ex: 11999998888).' };
    }
  } else if (type === 'aleatoria') {
    // Chave EVP costuma ter 32 ou 36 caracteres (com ou sem hífens)
    if (clean.length < 28) {
      return { valid: false, message: 'Chave Aleatória (EVP) do Banco Central inválida.' };
    }
  }

  return { valid: true };
}

/**
 * Testa a conexão com o Mercado Pago validando o Access Token
 */
export async function testMercadoPagoConnection(accessToken: string): Promise<{
  success: boolean;
  user?: { id: number; nickname: string; email: string; site_id: string };
  error?: string;
}> {
  if (!accessToken || !accessToken.trim()) {
    return { success: false, error: 'Access Token não informado.' };
  }
  try {
    const res = await fetch('https://api.mercadopago.com/users/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken.trim()}`,
      },
    });
    const data = await res.json();
    if (res.ok && data?.id) {
      return {
        success: true,
        user: {
          id: data.id,
          nickname: data.nickname || data.first_name || 'Conta Mercado Pago',
          email: data.email || '',
          site_id: data.site_id || 'MLB',
        },
      };
    }
    return {
      success: false,
      error: data?.message || 'Access Token inválido ou expirado no Mercado Pago.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Falha ao conectar aos servidores do Mercado Pago.',
    };
  }
}

/**
 * Testa a conexão com a API do Asaas
 */
export async function testAsaasConnection(
  apiKey: string,
  environment: 'production' | 'sandbox' = 'production'
): Promise<{
  success: boolean;
  account?: { name: string; email: string; companyName?: string };
  error?: string;
}> {
  if (!apiKey || !apiKey.trim()) {
    return { success: false, error: 'Chave de API do Asaas não informada.' };
  }
  const baseUrl = environment === 'sandbox' ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3';
  try {
    const res = await fetch(`${baseUrl}/myAccount`, {
      method: 'GET',
      headers: {
        access_token: apiKey.trim(),
      },
    });
    const data = await res.json();
    if (res.ok && data?.id) {
      return {
        success: true,
        account: {
          name: data.name || data.companyName || 'Conta Asaas',
          email: data.email || '',
          companyName: data.companyName,
        },
      };
    }
    return {
      success: false,
      error: data?.errors?.[0]?.description || 'Chave de API do Asaas inválida ou expirada.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Falha ao conectar aos servidores do Asaas.',
    };
  }
}
