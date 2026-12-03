import { supabase } from '../lib/supabase';

export interface BookingPaymentRecord {
  id: string;
  appointmentId?: string | null;
  txId: string;
  clientName: string;
  clientPhone: string;
  description: string;
  type: 'Sinal de Reserva' | 'Total do Atendimento' | 'Assinatura Mensal';
  method: 'PIX Dinâmico' | 'Cartão de Crédito' | 'Cartão Débito';
  amount: number;
  status: 'Aprovado' | 'Pendente' | 'Expirado' | 'Estornado';
  createdAt: string;
  pixPayload?: string;
  isPersisted: boolean;
}

function mapStatusFromDb(status?: string | null): BookingPaymentRecord['status'] {
  if (status === 'pago' || status === 'isento') return 'Aprovado';
  if (status === 'estornado') return 'Estornado';
  if (status === 'expirado') return 'Expirado';
  return 'Pendente';
}

function mapRowToRecord(row: any): BookingPaymentRecord {
  const shortId = String(row.id || '').replace(/-/g, '').slice(0, 6).toUpperCase();
  const d = row.created_at ? new Date(row.created_at) : null;
  const chargeType = row.charge_type || (row.remaining_amount > 0 ? 'Sinal de Reserva' : 'Total do Atendimento');
  const gateway = String(row.payment_gateway || 'pix_manual').toLowerCase();

  return {
    id: row.id,
    appointmentId: row.appointment_id || null,
    txId: `PIX-${shortId}`,
    clientName: row.client_name || 'Cliente',
    clientPhone: row.client_phone || '',
    description: row.service_name || 'Cobrança Pix',
    type:
      chargeType === 'Assinatura Mensal'
        ? 'Assinatura Mensal'
        : chargeType === 'Total do Atendimento'
        ? 'Total do Atendimento'
        : 'Sinal de Reserva',
    method: gateway.includes('stripe') ? 'Cartão de Crédito' : 'PIX Dinâmico',
    amount: Number(row.deposit_amount ?? row.total_service_price) || 0,
    status: mapStatusFromDb(row.payment_status),
    createdAt:
      d && !isNaN(d.getTime())
        ? d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : 'Hoje',
    pixPayload: row.pix_copy_paste || undefined,
    isPersisted: true,
  };
}

export async function fetchBookingPaymentsFromSupabase(
  tenantId: string
): Promise<BookingPaymentRecord[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('booking_payments')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar booking_payments:', error);
    throw new Error(error.message || 'Erro ao carregar pagamentos do banco de dados.');
  }

  return (data || []).map(mapRowToRecord);
}

export async function createManualChargeInSupabase(
  tenantId: string,
  params: {
    appointmentId?: string | null;
    clientName: string;
    clientPhone?: string;
    description: string;
    chargeType: 'Sinal de Reserva' | 'Total do Atendimento' | 'Assinatura Mensal';
    amount: number;
    gateway: string;
    pixCopyPaste: string;
    initialStatus?: 'pendente' | 'pago';
  }
): Promise<BookingPaymentRecord> {
  const status = params.initialStatus || 'pendente';
  const { data, error } = await supabase
    .from('booking_payments')
    .insert({
      tenant_id: tenantId,
      appointment_id: params.appointmentId || null,
      client_name: params.clientName.trim(),
      client_phone: params.clientPhone?.trim() || null,
      service_name: params.description.trim() || 'Cobrança Pix',
      total_service_price: params.amount,
      deposit_amount: params.amount,
      deposit_percentage: params.chargeType === 'Sinal de Reserva' ? 100 : null,
      remaining_amount: 0,
      payment_status: status,
      payment_gateway: params.gateway || 'pix_manual',
      charge_type: params.chargeType,
      pix_copy_paste: params.pixCopyPaste || null,
      paid_at: status === 'pago' ? new Date().toISOString() : null,
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao gravar cobrança em booking_payments:', error);
    throw new Error(error?.message || 'Não foi possível salvar a cobrança no banco de dados.');
  }

  return mapRowToRecord(data);
}

export async function updateBookingPaymentStatusInSupabase(
  tenantId: string,
  paymentId: string,
  status: 'pago' | 'estornado' | 'expirado'
): Promise<BookingPaymentRecord> {
  const { data, error } = await supabase
    .from('booking_payments')
    .update({
      payment_status: status,
      paid_at: status === 'pago' ? new Date().toISOString() : null,
    })
    .eq('id', paymentId)
    .eq('tenant_id', tenantId)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao atualizar status de booking_payments:', error);
    throw new Error(error?.message || 'Não foi possível atualizar o status do pagamento no banco.');
  }

  return mapRowToRecord(data);
}
