import { supabase } from '../lib/supabase';
import { Appointment, AppointmentStatus } from '../types';
import { sendZapiTextMessage, ZapiConfig } from './zapiService';

export function mapDbAppointmentToAppAppointment(row: any): Appointment {
  const scheduledDate = new Date(row.scheduled_at);
  const timeStr = !isNaN(scheduledDate.getTime()) 
    ? scheduledDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '09:00';
  
  let dateStr = '';
  if (!isNaN(scheduledDate.getTime())) {
    const year = scheduledDate.getFullYear();
    const month = String(scheduledDate.getMonth() + 1).padStart(2, '0');
    const day = String(scheduledDate.getDate()).padStart(2, '0');
    dateStr = `${year}-${month}-${day}`;
  }

  const initials = (row.client_name || 'Cliente')
    .split(' ')
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return {
    id: row.id,
    tenantId: row.tenant_id,
    clientId: row.client_id || undefined,
    serviceId: row.service_id || undefined,
    professionalId: row.professional_id || undefined,
    time: timeStr,
    date: dateStr,
    clientName: row.client_name,
    clientPhone: row.client_phone || '',
    clientInitials: initials,
    service: row.service_name,
    professional: row.professional_name,
    status: (row.status || 'AGENDADO') as AppointmentStatus,
    price: Number(row.price) || 0,
    duration: row.duration_minutes ? `${row.duration_minutes} min` : '45 min',
    notes: row.notes || undefined,
    bookingModality:
      row.booking_modality === 'online' ||
      (typeof row.notes === 'string' && row.notes.includes('[Online / Meet]'))
        ? 'online'
        : 'presencial',
    meetingUrl: row.meeting_url || undefined,
    isConsultation:
      Boolean(row.is_consultation) ||
      (typeof row.notes === 'string' && row.notes.includes('[Avaliação')),
  };
}

export async function fetchAppointmentsFromSupabase(tenantId?: string, tenantSlugOrName?: string): Promise<Appointment[]> {
  if (!tenantId) return [];

  try {
    const { data, error } = await supabase
      .from('appointments')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('scheduled_at', { ascending: true });

    if (!error && data) {
      return data.map(mapDbAppointmentToAppAppointment);
    }
  } catch (err) {
    console.warn('Aviso ao buscar agendamentos:', err);
  }

  return [];
}

/**
 * Converte data e hora de forma segura para o fuso horário local sem bugs de UTC
 */
export function parseLocalDateTime(dateStr?: string, timeStr?: string): Date {
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth();
  let day = now.getDate();

  if (dateStr) {
    if (dateStr.includes('-')) {
      const parts = dateStr.split('T')[0].split('-').map(Number);
      if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        year = parts[0];
        month = parts[1] - 1;
        day = parts[2];
      }
    } else if (dateStr.includes('/')) {
      const parts = dateStr.split('/').map(Number);
      if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        day = parts[0];
        month = parts[1] - 1;
        year = parts[2];
      }
    }
  }

  let hours = 9;
  let mins = 0;
  if (timeStr) {
    const timeParts = timeStr.split(':').map(Number);
    if (timeParts.length >= 2 && !isNaN(timeParts[0]) && !isNaN(timeParts[1])) {
      hours = timeParts[0];
      mins = timeParts[1];
    }
  }

  return new Date(year, month, day, hours, mins, 0, 0);
}

/**
 * Busca apenas slots ocupados (sem PII de clientes) via RPC get_busy_slots para agendamento público.
 */
export async function fetchBusySlotsFromSupabase(tenantId?: string): Promise<Appointment[]> {
  if (!tenantId) return [];

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 45 * 24 * 60 * 60 * 1000);

  const { data, error } = await supabase.rpc('get_busy_slots', {
    p_tenant_id: tenantId,
    p_date_start: start.toISOString(),
    p_date_end: end.toISOString(),
  });

  if (error || !data) {
    console.warn('Aviso ao buscar slots ocupados via get_busy_slots:', error);
    return [];
  }

  return data.map((slot, idx) =>
    mapDbAppointmentToAppAppointment({
      id: `slot-${idx}-${slot.scheduled_at}`,
      tenant_id: tenantId,
      professional_id: slot.professional_id,
      professional_name: slot.professional_name || 'Profissional',
      scheduled_at: slot.scheduled_at,
      duration_minutes: slot.duration_minutes || 30,
      client_name: 'Reservado',
      client_phone: '',
      service_name: 'Horário ocupado',
      status: 'CONFIRMADO',
      price: 0,
    })
  );
}

/**
 * Verifica no banco de dados se o horário solicitado está livre para o profissional/estabelecimento
 * usando a RPC segura get_busy_slots (sem expor PII de clientes).
 */
export async function checkSlotAvailabilityInSupabase(params: {
  tenantId: string;
  scheduledAt: string | Date;
  durationMinutes: number;
  professionalName?: string;
}): Promise<{ available: boolean; reason?: string }> {
  const targetStart = typeof params.scheduledAt === 'string'
    ? new Date(params.scheduledAt)
    : params.scheduledAt;
  const now = new Date();

  // 1. Regra: Não permitir agendamentos em horários passados (tolerância de 5 min)
  if (targetStart.getTime() < now.getTime() - 5 * 60 * 1000) {
    return {
      available: false,
      reason: 'Não é permitido agendar horários que já passaram.',
    };
  }

  const targetEnd = new Date(targetStart.getTime() + params.durationMinutes * 60000);

  try {
    // 2. Consulta horários ocupados do mesmo dia via RPC get_busy_slots (segura para anon e authenticated)
    const dayStart = new Date(targetStart.getFullYear(), targetStart.getMonth(), targetStart.getDate(), 0, 0, 0, 0);
    const dayEnd = new Date(targetStart.getFullYear(), targetStart.getMonth(), targetStart.getDate(), 23, 59, 59, 999);

    const { data: conflicts, error } = await supabase.rpc('get_busy_slots', {
      p_tenant_id: params.tenantId,
      p_date_start: dayStart.toISOString(),
      p_date_end: dayEnd.toISOString(),
    });

    if (!error && conflicts && conflicts.length > 0) {
      for (const apt of conflicts) {
        if (
          params.professionalName &&
          params.professionalName !== 'Qualquer Profissional' &&
          params.professionalName !== 'any' &&
          apt.professional_name &&
          apt.professional_name !== params.professionalName
        ) {
          continue;
        }

        const aptStart = new Date(apt.scheduled_at);
        const aptDuration = apt.duration_minutes || 30;
        const aptEnd = new Date(aptStart.getTime() + aptDuration * 60000);

        // Verifica sobreposição de intervalos: (StartA < EndB) e (EndA > StartB)
        if (targetStart < aptEnd && targetEnd > aptStart) {
          return {
            available: false,
            reason: `O horário ${targetStart.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} já foi reservado para ${apt.professional_name || 'este profissional'}.`,
          };
        }
      }
    }
  } catch (err) {
    console.warn('Aviso ao checar disponibilidade no Supabase:', err);
  }

  return { available: true };
}

export async function createAppointmentInSupabase(
  appointment: Omit<Appointment, 'id'> & { tenantId: string }
): Promise<Appointment> {
  // Parse date and time into local scheduledDate accurately
  const scheduledDate = parseLocalDateTime(appointment.date, appointment.time);
  const durationMin = parseInt(appointment.duration?.replace(/\D/g, '') || '45', 10);

  // 1. Checagem de concorrência e horário passado no banco
  const availability = await checkSlotAvailabilityInSupabase({
    tenantId: appointment.tenantId,
    scheduledAt: scheduledDate,
    durationMinutes: durationMin,
    professionalName: appointment.professional,
  });

  if (!availability.available) {
    throw new Error(`HORARIO_INDISPONIVEL: ${availability.reason || 'Este horário não está mais disponível.'}`);
  }

  // 1.1 Se não há usuário autenticado (visitante público em /agendar/:slug), usa RPC atômica create_public_booking
  const { data: authData } = await supabase.auth.getUser();
  const isUuid = (str?: string | null) =>
    Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

  if (!authData?.user) {
    const { data: rpcRow, error: rpcErr } = await supabase.rpc('create_public_booking', {
      p_tenant_id: appointment.tenantId,
      p_client_name: appointment.clientName,
      p_client_phone: appointment.clientPhone || '',
      p_client_email: null,
      p_service_id: isUuid(appointment.serviceId) ? appointment.serviceId! : null,
      p_service_name: appointment.service || 'Serviço',
      p_professional_id: isUuid(appointment.professionalId) ? appointment.professionalId! : null,
      p_professional_name: appointment.professional || 'Profissional',
      p_scheduled_at: scheduledDate.toISOString(),
      p_duration_minutes: durationMin,
      p_price: Number(appointment.price) || 0,
      p_status: appointment.status || 'CONFIRMADO',
      p_notes: appointment.notes || null,
    });

    if (rpcErr || !rpcRow) {
      throw new Error(rpcErr?.message || 'Não foi possível concluir o agendamento online.');
    }

    return mapDbAppointmentToAppAppointment(rpcRow);
  }

  // 2. Resolução de IDs relacionais (client_id, service_id, professional_id) para usuários autenticados
  let resolvedClientId: string | null = appointment.clientId || null;
  let resolvedServiceId: string | null = appointment.serviceId || null;
  let resolvedProfessionalId: string | null = appointment.professionalId || null;

  try {
    // 2.1 Garantir/Localizar registro do cliente na tabela 'clients'
    if (!resolvedClientId) {
      const cleanPhone = (appointment.clientPhone || '').trim();
      const phoneDigits = cleanPhone.replace(/\D/g, '');

      if (phoneDigits.length >= 8) {
        const { data: existingByPhone } = await supabase
          .from('clients')
          .select('id, phone')
          .eq('tenant_id', appointment.tenantId)
          .or(`phone.eq.${cleanPhone},phone.ilike.%${phoneDigits.slice(-8)}%`)
          .limit(1)
          .maybeSingle();

        if (existingByPhone?.id) {
          resolvedClientId = existingByPhone.id;
        }
      }

      if (!resolvedClientId && appointment.clientName?.trim()) {
        const { data: existingByName } = await supabase
          .from('clients')
          .select('id')
          .eq('tenant_id', appointment.tenantId)
          .ilike('name', appointment.clientName.trim())
          .limit(1)
          .maybeSingle();

        if (existingByName?.id && phoneDigits.length < 8) {
          resolvedClientId = existingByName.id;
        }
      }

      if (!resolvedClientId && appointment.clientName?.trim()) {
        const { data: createdClient } = await supabase
          .from('clients')
          .insert({
            tenant_id: appointment.tenantId,
            name: appointment.clientName.trim(),
            phone: cleanPhone || '',
            notes: appointment.service || null,
            status: 'Ativo',
          })
          .select('id')
          .maybeSingle();

        if (createdClient?.id) {
          resolvedClientId = createdClient.id;
        }
      }
    }

    // 2.2 Localizar professional_id
    if (!resolvedProfessionalId && appointment.professional && appointment.professional !== 'Qualquer Profissional' && appointment.professional !== 'any') {
      const { data: profRow } = await supabase
        .from('professionals')
        .select('id')
        .eq('tenant_id', appointment.tenantId)
        .ilike('name', `%${appointment.professional}%`)
        .limit(1)
        .maybeSingle();
      if (profRow?.id) {
        resolvedProfessionalId = profRow.id;
      }
    }

    // 2.3 Localizar service_id
    if (!resolvedServiceId && appointment.service) {
      const { data: srvRow } = await supabase
        .from('services')
        .select('id')
        .eq('tenant_id', appointment.tenantId)
        .ilike('name', `%${appointment.service}%`)
        .limit(1)
        .maybeSingle();
      if (srvRow?.id) {
        resolvedServiceId = srvRow.id;
      }
    }
  } catch (lookupErr) {
    console.warn('Nota ao vincular chaves relacionais do agendamento:', lookupErr);
  }

  const payload: any = {
    tenant_id: appointment.tenantId,
    client_name: appointment.clientName,
    client_phone: appointment.clientPhone || '',
    service_name: appointment.service,
    professional_name: appointment.professional,
    scheduled_at: scheduledDate.toISOString(),
    duration_minutes: durationMin,
    status: appointment.status || 'AGENDADO',
    price: appointment.price || 0,
  };

  if (resolvedClientId) payload.client_id = resolvedClientId;
  if (resolvedProfessionalId) payload.professional_id = resolvedProfessionalId;
  if (resolvedServiceId) payload.service_id = resolvedServiceId;
  if (appointment.notes) payload.notes = appointment.notes;

  const extendedPayload: any = {
    ...payload,
    booking_modality: appointment.bookingModality || 'presencial',
    meeting_url: appointment.meetingUrl || null,
    is_consultation: Boolean(appointment.isConsultation),
  };

  let { data, error } = await supabase
    .from('appointments')
    .insert(extendedPayload)
    .select()
    .single();

  if (error && (error.code === '42703' || error.message?.includes('does not exist'))) {
    const fallback = await supabase
      .from('appointments')
      .insert(payload)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    if (error.code === '23P01' || error.message?.includes('overlap')) {
      throw new Error('HORARIO_INDISPONIVEL: Este horário acabou de ser reservado por outro cliente. Por favor, selecione outro horário.');
    }
    console.error('Erro retornado pelo Supabase ao gravar agendamento:', error);
    throw new Error(`Falha ao salvar no banco de dados: ${error.message}`);
  }

  if (data) {
    const createdAppointment = mapDbAppointmentToAppAppointment(data);

    // Disparo automático via Z-API
    const clientPhone = appointment.clientPhone || createdAppointment.clientPhone;
    if (clientPhone && clientPhone.replace(/\D/g, '').length >= 8) {
      (async () => {
        try {
          let zapiConfig: Partial<ZapiConfig> = {};
          let tenantName = 'nosso estabelecimento';
          let tenantAddress = '';

          const { data: tenantData } = await supabase
            .from('tenants')
            .select('name, address, settings')
            .eq('id', appointment.tenantId)
            .maybeSingle();

          if (tenantData) {
            tenantName = tenantData.name || tenantName;
            tenantAddress = tenantData.address || '';
            const s = tenantData.settings as any;
            if (s) {
              zapiConfig = {
                instanceId: s.zapiInstanceId,
                token: s.zapiToken,
                clientToken: s.zapiClientToken,
              };
            }
          }

          const firstName = (appointment.clientName || 'Cliente').split(' ')[0];
          const rawDate = createdAppointment.date || appointment.date || '';
          let dateFormatted = rawDate || 'Data Agendada';
          if (rawDate && rawDate.includes('-')) {
            const [y, m, d] = rawDate.split('T')[0].split('-');
            if (y && m && d) {
              const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
              const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
              const weekday = weekdays[dt.getDay()] || '';
              dateFormatted = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}${weekday ? ` (${weekday})` : ''}`;
            }
          }
          const timeFormatted = createdAppointment.time || appointment.time || '';
          const profFormatted = appointment.professional || createdAppointment.professional || 'Profissional';
          const servFormatted = appointment.service || createdAppointment.service || 'Atendimento';

          const msg = `Olá, ${firstName}! 👋\n\nConfirmamos seu horário na *${tenantName}*:\n✂️ Procedimento: *${servFormatted}*\n📅 Data: *${dateFormatted}*\n⏰ Horário: *${timeFormatted}*\n💈 Especialista: *${profFormatted}*${tenantAddress ? `\n📍 Endereço: ${tenantAddress}` : ''}\n\nTe aguardamos com pontualidade!`;


          const res = await sendZapiTextMessage({
            phone: clientPhone,
            message: msg,
            config: zapiConfig,
          });
          console.log('[Z-API Auto Dispatch] Resultado:', res);
        } catch (dispatchErr) {
          console.warn('[Z-API Auto Dispatch] Erro ao enviar mensagem:', dispatchErr);
        }
      })();
    }

    return createdAppointment;
  }

  throw new Error('Falha ao obter confirmação de agendamento do banco de dados.');
}

export async function updateAppointmentStatusInSupabase(
  id: string,
  newStatus: AppointmentStatus
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { data: updatedApt, error } = await supabase
    .from('appointments')
    .update({ status: newStatus, updated_at: nowIso })
    .eq('id', id)
    .select('id, tenant_id, client_id, client_name, client_phone, service_name')
    .maybeSingle();

  if (error) {
    console.error(`Erro ao atualizar status do agendamento ${id}:`, error);
    throw new Error(error.message || 'Não foi possível atualizar o status do agendamento.');
  }

  // Ao concluir o procedimento, garante o vínculo e atualiza o cadastro/histórico do cliente
  if (newStatus === 'CONCLUIDO' && updatedApt?.tenant_id) {
    try {
      let targetClientId: string | null = updatedApt.client_id || null;

      if (!targetClientId && updatedApt.client_name?.trim()) {
        const cleanPhone = (updatedApt.client_phone || '').trim();
        const phoneDigits = cleanPhone.replace(/\D/g, '');

        if (phoneDigits.length >= 8) {
          const { data: foundByPhone } = await supabase
            .from('clients')
            .select('id')
            .eq('tenant_id', updatedApt.tenant_id)
            .or(`phone.eq.${cleanPhone},phone.ilike.%${phoneDigits.slice(-8)}%`)
            .limit(1)
            .maybeSingle();
          if (foundByPhone?.id) targetClientId = foundByPhone.id;
        }

        if (!targetClientId) {
          const { data: foundByName } = await supabase
            .from('clients')
            .select('id')
            .eq('tenant_id', updatedApt.tenant_id)
            .ilike('name', updatedApt.client_name.trim())
            .limit(1)
            .maybeSingle();
          if (foundByName?.id) targetClientId = foundByName.id;
        }

        if (!targetClientId) {
          const { data: createdClient } = await supabase
            .from('clients')
            .insert({
              tenant_id: updatedApt.tenant_id,
              name: updatedApt.client_name.trim(),
              phone: cleanPhone,
              notes: updatedApt.service_name || null,
              status: 'Ativo',
            })
            .select('id')
            .maybeSingle();
          if (createdClient?.id) targetClientId = createdClient.id;
        }

        if (targetClientId) {
          await supabase
            .from('appointments')
            .update({ client_id: targetClientId })
            .eq('id', id);
        }
      }

      if (targetClientId) {
        await supabase
          .from('clients')
          .update({
            status: 'Ativo',
            updated_at: nowIso,
          })
          .eq('id', targetClientId);
      }
    } catch (syncErr) {
      console.warn('Aviso ao sincronizar histórico do cliente após conclusão:', syncErr);
    }
  }
}

export async function updateAppointmentInSupabase(
  id: string,
  appointment: Partial<Appointment>
): Promise<Appointment> {
  const payload: any = {
    updated_at: new Date().toISOString(),
  };

  if (appointment.clientName !== undefined) payload.client_name = appointment.clientName;
  if (appointment.clientPhone !== undefined) payload.client_phone = appointment.clientPhone;
  if (appointment.service !== undefined) payload.service_name = appointment.service;
  if (appointment.professional !== undefined) payload.professional_name = appointment.professional;
  if (appointment.status !== undefined) payload.status = appointment.status;
  if (appointment.price !== undefined) payload.price = appointment.price;
  if (appointment.duration !== undefined) {
    payload.duration_minutes = parseInt(appointment.duration.replace(/\D/g, '') || '30', 10);
  }

  if (appointment.date || appointment.time) {
    const scheduledDate = parseLocalDateTime(appointment.date, appointment.time);
    payload.scheduled_at = scheduledDate.toISOString();
  }

  const { data, error } = await supabase
    .from('appointments')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    console.error(`Erro ao atualizar agendamento ${id}:`, error);
    throw new Error(error?.message || 'Não foi possível atualizar o agendamento no banco de dados.');
  }

  return mapDbAppointmentToAppAppointment(data);
}

export async function deleteAppointmentInSupabase(id: string): Promise<void> {
  const { error } = await supabase
    .from('appointments')
    .delete()
    .eq('id', id);

  if (error) {
    console.error(`Erro ao excluir agendamento ${id}:`, error);
    throw new Error(error.message || 'Não foi possível excluir o agendamento no banco de dados.');
  }
}

export interface ScheduleBlockItem {
  id: string;
  tenantId: string;
  professionalId?: string;
  professional: string;
  date: string;
  time: string;
  duration: string;
  reason: string;
}

export async function fetchScheduleBlocksFromSupabase(
  tenantId?: string,
  blockDate?: string
): Promise<ScheduleBlockItem[]> {
  if (!tenantId) return [];

  let query = supabase
    .from('schedule_blocks')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('start_time', { ascending: true });

  if (blockDate) {
    query = query.eq('block_date', blockDate);
  }

  const { data, error } = await query;
  if (error) {
    console.error('Erro ao buscar bloqueios de agenda no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar bloqueios de horário.');
  }

  return (data || []).map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    professionalId: row.professional_id || undefined,
    professional: row.professional_name,
    date: row.block_date,
    time: row.start_time,
    duration: `${row.duration_minutes || 30} min`,
    reason: row.reason || 'Intervalo / Bloqueio',
  }));
}

export async function createScheduleBlockInSupabase(params: {
  tenantId: string;
  professionalId?: string;
  professional: string;
  date: string;
  time: string;
  duration: string;
  reason: string;
}): Promise<ScheduleBlockItem> {
  const durationMinutes = parseInt(params.duration.replace(/\D/g, '') || '30', 10) || 30;

  const { data, error } = await supabase
    .from('schedule_blocks')
    .insert({
      tenant_id: params.tenantId,
      professional_id: params.professionalId || null,
      professional_name: params.professional,
      block_date: params.date,
      start_time: params.time,
      duration_minutes: durationMinutes,
      reason: params.reason.trim() || 'Intervalo / Bloqueio',
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar bloqueio de agenda no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar o bloqueio de horário no banco de dados.');
  }

  return {
    id: data.id,
    tenantId: data.tenant_id,
    professionalId: data.professional_id || undefined,
    professional: data.professional_name,
    date: data.block_date,
    time: data.start_time,
    duration: `${data.duration_minutes || 30} min`,
    reason: data.reason || 'Intervalo / Bloqueio',
  };
}

export async function deleteScheduleBlockInSupabase(id: string): Promise<void> {
  const { error } = await supabase
    .from('schedule_blocks')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Erro ao remover bloqueio de agenda no Supabase:', error);
    throw new Error(error.message || 'Não foi possível remover o bloqueio de horário.');
  }
}

export async function createBookingPaymentInSupabase(params: {
  tenantId: string;
  appointmentId?: string | null;
  clientName: string;
  clientPhone?: string;
  serviceName: string;
  totalServicePrice: number;
  depositAmount: number;
  depositPercentage?: number;
  remainingAmount: number;
  paymentStatus?: 'pendente' | 'pago' | 'expirado' | 'estornado' | 'isento';
  paymentGateway?: string;
  pixQrCode?: string;
  pixCopyPaste?: string;
}): Promise<void> {
  const { error } = await supabase.from('booking_payments').insert({
    tenant_id: params.tenantId,
    appointment_id: params.appointmentId || null,
    client_name: params.clientName,
    client_phone: params.clientPhone || null,
    service_name: params.serviceName,
    total_service_price: params.totalServicePrice,
    deposit_amount: params.depositAmount,
    deposit_percentage: params.depositPercentage ?? null,
    remaining_amount: params.remainingAmount,
    payment_status: params.paymentStatus || 'pendente',
    payment_gateway: params.paymentGateway || 'pix_manual',
    pix_qr_code: params.pixQrCode || null,
    pix_copy_paste: params.pixCopyPaste || null,
  });

  if (error) {
    console.error('Erro ao registrar sinal em booking_payments:', error);
    throw new Error(error.message || 'Não foi possível registrar o pagamento do sinal.');
  }
}
