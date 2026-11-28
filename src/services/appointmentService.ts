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
 * Verifica no banco de dados se o horário solicitado está livre para o profissional/estabelecimento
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
    // 2. Consulta agendamentos ativos que sobrepõem o mesmo dia no Supabase
    const dayStart = new Date(targetStart.getFullYear(), targetStart.getMonth(), targetStart.getDate(), 0, 0, 0, 0);
    const dayEnd = new Date(targetStart.getFullYear(), targetStart.getMonth(), targetStart.getDate(), 23, 59, 59, 999);

    let query = supabase
      .from('appointments')
      .select('id, scheduled_at, duration_minutes, professional_name, status')
      .eq('tenant_id', params.tenantId)
      .gte('scheduled_at', dayStart.toISOString())
      .lte('scheduled_at', dayEnd.toISOString())
      .not('status', 'in', '("CANCELADO","NAO_COMPARECEU")');

    if (params.professionalName && params.professionalName !== 'Qualquer Profissional' && params.professionalName !== 'any') {
      query = query.eq('professional_name', params.professionalName);
    }

    const { data: conflicts, error } = await query;

    if (!error && conflicts && conflicts.length > 0) {
      for (const apt of conflicts) {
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

  // 2. Resolução de IDs relacionais (client_id, service_id, professional_id)
  let resolvedClientId: string | null = appointment.clientId || null;
  let resolvedServiceId: string | null = appointment.serviceId || null;
  let resolvedProfessionalId: string | null = appointment.professionalId || null;

  try {
    // 2.1 Garantir/Localizar registro do cliente na tabela 'clients'
    if (!resolvedClientId) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: existingClient } = await supabase
          .from('clients')
          .select('id')
          .eq('tenant_id', appointment.tenantId)
          .or(`user_id.eq.${user.id},email.eq.${user.email || ''},phone.eq.${appointment.clientPhone || ''}`)
          .limit(1)
          .maybeSingle();

        if (existingClient?.id) {
          resolvedClientId = existingClient.id;
        } else {
          const { data: createdClient } = await supabase
            .from('clients')
            .insert({
              tenant_id: appointment.tenantId,
              user_id: user.id,
              name: appointment.clientName,
              phone: appointment.clientPhone || '',
              email: user.email || null,
              status: 'Novo',
            })
            .select('id')
            .maybeSingle();

          if (createdClient?.id) {
            resolvedClientId = createdClient.id;
          }
        }
      } else if (appointment.clientPhone) {
        const { data: existingClient } = await supabase
          .from('clients')
          .select('id')
          .eq('tenant_id', appointment.tenantId)
          .eq('phone', appointment.clientPhone)
          .limit(1)
          .maybeSingle();

        if (existingClient?.id) {
          resolvedClientId = existingClient.id;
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

  const { data, error } = await supabase
    .from('appointments')
    .insert(payload)
    .select()
    .single();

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
  try {
    await supabase
      .from('appointments')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);
  } catch (error) {
    console.warn(`Aviso ao atualizar status do agendamento ${id}:`, error);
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
    const todayStr = appointment.date || new Date().toISOString().split('T')[0];
    const [hours, mins] = (appointment.time || '09:00').split(':').map(Number);
    const scheduledDate = new Date(todayStr);
    scheduledDate.setHours(hours || 9, mins || 0, 0, 0);
    payload.scheduled_at = scheduledDate.toISOString();
  }

  try {
    const { data, error } = await supabase
      .from('appointments')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (!error && data) {
      return mapDbAppointmentToAppAppointment(data);
    }
  } catch (error) {
    console.warn(`Aviso ao atualizar agendamento ${id}:`, error);
  }

  return {
    id: id,
    tenantId: appointment.tenantId || '',
    time: appointment.time || '09:00',
    date: appointment.date || '',
    clientName: appointment.clientName || 'Cliente',
    clientPhone: appointment.clientPhone || '',
    clientInitials: appointment.clientInitials || 'CL',
    service: appointment.service || 'Serviço',
    professional: appointment.professional || 'Profissional',
    status: appointment.status || 'AGENDADO',
    price: appointment.price || 0,
    duration: appointment.duration || '45 min',
  };
}

export async function deleteAppointmentInSupabase(id: string): Promise<void> {
  try {
    await supabase
      .from('appointments')
      .delete()
      .eq('id', id);
  } catch (error) {
    console.warn(`Aviso ao excluir agendamento ${id}:`, error);
  }
}
