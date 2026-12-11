import React, { useState, useMemo, useEffect } from 'react';
import { Appointment, AppointmentStatus, ScreenType, Professional } from '../types';
import { useTenant } from '../context/TenantContext';
import {
  fetchScheduleBlocksFromSupabase,
  createScheduleBlockInSupabase,
  deleteScheduleBlockInSupabase,
} from '../services/appointmentService';

interface AgendaViewProps {
  onOpenNewAppointment: () => void;
  onTriggerToast: (msg: string) => void;
  onOpenWhatsAppChat: (phone?: string, name?: string) => void;
  onNavigate?: (screen: ScreenType) => void;
  appointments: Appointment[];
  professionals?: Professional[];
  onUpdateAppointmentStatus?: (id: string, newStatus: AppointmentStatus) => void;
  onAddAppointment?: (apt: Appointment) => void;
}

interface BlockedSlot {
  id: string;
  professional: string;
  time: string;
  duration: string;
  reason: string;
}

function getTodayIsoString(): string {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeToIsoDate(dateVal?: string): string {
  if (!dateVal) return '';
  const trimmed = dateVal.trim();
  if (trimmed.includes('-')) {
    const mainPart = trimmed.split('T')[0];
    const parts = mainPart.split('-');
    if (parts.length === 3) {
      const [y, m, d] = parts;
      if (y.length === 4) {
        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
      }
    }
  }
  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length === 3) {
      const [d, m, y] = parts;
      const fullYear = y.length === 2 ? `20${y}` : y;
      return `${fullYear}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }
  return trimmed;
}

function isAppointmentOnDate(apt: Appointment, targetIsoDate: string): boolean {
  if (!apt.date) {
    return false;
  }
  const aptIso = normalizeToIsoDate(apt.date);
  return aptIso === targetIsoDate;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  onOpenNewAppointment,
  onTriggerToast,
  onOpenWhatsAppChat,
  onNavigate,
  appointments = [],
  professionals = [],
  onUpdateAppointmentStatus,
  onAddAppointment,
}) => {
  const { activeTenant } = useTenant();
  const [viewMode, setViewMode] = useState<'diaria' | 'semanal'>('diaria');
  const [selectedProf, setSelectedProf] = useState<string>('todos');
  const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
  const [selectedIsoDate, setSelectedIsoDate] = useState<string>(getTodayIsoString());

  // Dynamic calculation of week days around selectedIsoDate
  const weekDays = useMemo(() => {
    const [y, m, d] = selectedIsoDate.split('-').map((v) => parseInt(v, 10));
    const targetDate = new Date(y, (m || 1) - 1, d || 1);
    const dayOfWeek = targetDate.getDay(); // 0 is Sun, 1 is Mon
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(targetDate);
    monday.setDate(targetDate.getDate() + mondayOffset);

    const todayIso = getTodayIsoString();
    const daysShort = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    const fullWeekDays = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];

    return daysShort.map((label, i) => {
      const cur = new Date(monday);
      cur.setDate(monday.getDate() + i);
      const dayNum = cur.getDate();
      const monthShort = cur.toLocaleString('pt-BR', { month: 'short' }).replace('.', '');
      const fullMonth = cur.toLocaleString('pt-BR', { month: 'long' });
      const curIso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
      const isToday = curIso === todayIso;
      const isSelected = curIso === selectedIsoDate;
      const full = `${fullWeekDays[i]}, ${dayNum} de ${fullMonth}${isToday ? ' (Hoje)' : ''}`;

      return {
        label,
        day: `${dayNum} ${monthShort.charAt(0).toUpperCase() + monthShort.slice(1)}${isToday ? ' (Hoje)' : ''}`,
        full,
        isoDate: curIso,
        isToday,
        isSelected,
      };
    });
  }, [selectedIsoDate]);

  const currentDateObj = useMemo(() => {
    const found = weekDays.find((w) => w.isoDate === selectedIsoDate);
    if (found) return found;

    const [y, m, d] = selectedIsoDate.split('-').map((v) => parseInt(v, 10));
    const cur = new Date(y, (m || 1) - 1, d || 1);
    const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const weekday = weekdays[cur.getDay()] || '';
    const fullMonth = cur.toLocaleString('pt-BR', { month: 'long' });
    const isToday = selectedIsoDate === getTodayIsoString();

    return {
      label: weekday.slice(0, 3),
      day: `${d} ${cur.toLocaleString('pt-BR', { month: 'short' })}${isToday ? ' (Hoje)' : ''}`,
      full: `${weekday}, ${d} de ${fullMonth}${isToday ? ' (Hoje)' : ''}`,
      isoDate: selectedIsoDate,
      isToday,
      isSelected: true,
    };
  }, [weekDays, selectedIsoDate]);

  const handleShiftDay = (delta: number) => {
    const [y, m, d] = selectedIsoDate.split('-').map((v) => parseInt(v, 10));
    const dt = new Date(y, (m || 1) - 1, (d || 1) + delta);
    setSelectedIsoDate(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`);
  };

  const handleShiftWeek = (deltaWeeks: number) => {
    handleShiftDay(deltaWeeks * 7);
  };


  // Active list of professionals (either from props or derived from appointments)
  const activeProfs = useMemo(() => {
    if (professionals.length > 0) return professionals;
    const uniqueNames = Array.from(new Set(appointments.map((a) => a.professional).filter(Boolean)));
    if (uniqueNames.length > 0) {
      return uniqueNames.map((name, i) => ({
        id: `prof-derived-${i}`,
        name,
        role: 'Especialista',
        initials: name.slice(0, 2).toUpperCase(),
        activeAppointments: 0,
        capacityPercent: 0,
        colorClass: 'bg-[#7c3aed]',
      }));
    }
    return [
      {
        id: 'prof-default',
        name: activeTenant?.ownerName || 'Profissional Principal',
        role: 'Responsável',
        initials: (activeTenant?.ownerName || 'PR').slice(0, 2).toUpperCase(),
        activeAppointments: 0,
        capacityPercent: 0,
        colorClass: 'bg-[#7c3aed]',
      },
    ];
  }, [professionals, appointments, activeTenant?.ownerName]);

  // Blocked slots state loaded from Supabase schedule_blocks
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);

  useEffect(() => {
    let isMounted = true;
    if (!activeTenant?.id) {
      setBlockedSlots([]);
      return;
    }

    fetchScheduleBlocksFromSupabase(activeTenant.id, selectedIsoDate)
      .then((blocks) => {
        if (isMounted) {
          setBlockedSlots(
            blocks.map((b) => ({
              id: b.id,
              professional: b.professional,
              time: b.time,
              duration: b.duration,
              reason: b.reason,
            }))
          );
        }
      })
      .catch((err) => {
        console.warn('Erro ao carregar bloqueios de horário:', err);
        if (isMounted) setBlockedSlots([]);
      });

    return () => {
      isMounted = false;
    };
  }, [activeTenant?.id, selectedIsoDate]);

  // Form for blocking slot
  const [blockForm, setBlockForm] = useState({
    professional: activeProfs[0]?.name || 'Profissional',
    time: '12:00',
    duration: '30 min',
    reason: 'Intervalo / Almoço',
  });

  const timeSlots = [

    '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00',
    '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00'
  ];

  // Filter appointments for the selected day in daily view
  const currentDayAppointments = useMemo(() => {
    return appointments.filter((a) => isAppointmentOnDate(a, currentDateObj.isoDate));
  }, [appointments, currentDateObj.isoDate]);

  const handleStatusChange = (id: string, status: AppointmentStatus) => {
    if (onUpdateAppointmentStatus) {
      onUpdateAppointmentStatus(id, status);
    } else {
      onTriggerToast(`Status atualizado para: ${status}`);
    }
  };

  const resolveMeetUrl = (apt: Appointment): string => {
    const direct = (apt.meetingUrl || '').trim();
    if (direct) return direct;
    const tenantDefault = (activeTenant?.settings?.defaultMeetingUrl || '').trim();
    if (tenantDefault) return tenantDefault;
    return 'https://meet.new';
  };

  const handleOpenMeet = (apt: Appointment) => {
    const url = resolveMeetUrl(apt);
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    window.open(normalized, '_blank', 'noopener,noreferrer');
  };

  const handleSendMeetWhatsApp = (apt: Appointment) => {
    const meetUrl = (apt.meetingUrl || activeTenant?.settings?.defaultMeetingUrl || '').trim();
    const formattedDate = apt.date
      ? normalizeToIsoDate(apt.date).split('-').reverse().join('/')
      : currentDateObj.day;
    const clinicName = activeTenant?.name || 'nossa equipe';
    const text = meetUrl
      ? `Olá, ${apt.clientName}! Tudo bem? Segue o link da sua consulta de avaliação online (${apt.service}) com ${clinicName} no dia ${formattedDate} às ${apt.time}:\n\n${meetUrl}\n\nTe aguardamos lá!`
      : `Olá, ${apt.clientName}! Tudo bem? Confirmando sua consulta de avaliação online (${apt.service}) com ${clinicName} no dia ${formattedDate} às ${apt.time}. Em instantes enviaremos o link da sala do Google Meet!`;

    const digits = (apt.clientPhone || '').replace(/\D/g, '');
    if (digits.length >= 10) {
      const phoneWithDdi = digits.startsWith('55') ? digits : `55${digits}`;
      window.open(
        `https://wa.me/${phoneWithDdi}?text=${encodeURIComponent(text)}`,
        '_blank',
        'noopener,noreferrer'
      );
      onTriggerToast('Mensagem com link do Google Meet aberta no WhatsApp!');
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
      onTriggerToast('Cliente sem telefone válido. Mensagem copiada para a área de transferência!');
    }
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenant?.id) return;

    const profName = blockForm.professional || activeProfs[0]?.name || 'Geral';
    const matchedProf = professionals.find((p) => p.name === profName);

    try {
      const saved = await createScheduleBlockInSupabase({
        tenantId: activeTenant.id,
        professionalId: matchedProf?.id,
        professional: profName,
        date: selectedIsoDate,
        time: blockForm.time,
        duration: blockForm.duration,
        reason: blockForm.reason,
      });

      setBlockedSlots((prev) => [
        ...prev,
        {
          id: saved.id,
          professional: saved.professional,
          time: saved.time,
          duration: saved.duration,
          reason: saved.reason,
        },
      ]);
      setIsBlockModalOpen(false);
      onTriggerToast(`Horário ${saved.time} bloqueado e salvo no banco para ${saved.professional}`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar bloqueio de horário no banco de dados.');
    }
  };

  const handleDeleteBlock = async (id: string) => {
    try {
      await deleteScheduleBlockInSupabase(id);
      setBlockedSlots((prev) => prev.filter((b) => b.id !== id));
      onTriggerToast('Bloqueio removido da grade');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao remover bloqueio do banco de dados.');
    }
  };

  return (
    <div className="flex flex-col w-full gap-6 pb-12">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-[#131b2e] tracking-tight">
              Grade da Agenda
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-[#eaddff] text-[#630ed4] text-xs font-semibold">
              {activeTenant?.name || 'Empresa'}
            </span>
          </div>
          <p className="text-sm text-[#4a4455]">
            Gerenciamento de horários por especialista, controle de no-show e bloqueios de intervalo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Public Booking Link Shortcut */}
          <button
            id="btn-ver-agendamento-online-agenda"
            onClick={() => onNavigate?.('agendamento-online')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs sm:text-sm font-semibold transition-colors border border-emerald-200 shadow-xs cursor-pointer"
            type="button"
            title="Abrir página pública de agendamento que os clientes usam"
          >
            <span className="material-symbols-outlined text-[1.125rem] text-emerald-600">open_in_new</span>
            Página de Agendamento Online
          </button>

          {/* Block slot button */}
          <button
            id="btn-bloquear-horario"
            onClick={() => setIsBlockModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f2f3ff] hover:bg-[#eaedff] text-[#131b2e] text-xs sm:text-sm font-medium transition-colors border border-[#eaedff] cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem] text-amber-600">block</span>
            Bloquear Horário
          </button>

          {/* New appointment button */}
          <button
            onClick={onOpenNewAppointment}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-semibold shadow-sm hover:bg-[#630ed4] transition-all transform active:scale-95 cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">add</span>
            + Novo Agendamento
          </button>
        </div>
      </div>

      {/* Control Bar: View Mode, Professional Filter & Date */}
      <div className="p-4 rounded-xl bg-white shadow-sm border border-[#eaedff] flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Left: View mode selector & Professional */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Daily vs Weekly Toggle */}
          <div className="inline-flex p-0.5 rounded-lg bg-[#f2f3ff] border border-[#eaedff]">
            <button
              type="button"
              onClick={() => setViewMode('diaria')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'diaria'
                  ? 'bg-white text-[#630ed4] shadow-xs'
                  : 'text-[#4a4455] hover:text-[#131b2e]'
              }`}
            >
              <span className="material-symbols-outlined text-[1rem]">view_day</span>
              Visão Diária
            </button>
            <button
              type="button"
              onClick={() => setViewMode('semanal')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                viewMode === 'semanal'
                  ? 'bg-white text-[#630ed4] shadow-xs'
                  : 'text-[#4a4455] hover:text-[#131b2e]'
              }`}
            >
              <span className="material-symbols-outlined text-[1rem]">view_week</span>
              Visão Semanal
            </button>
          </div>

          {/* Professional Selector */}
          <div className="flex items-center gap-2 bg-[#f2f3ff] px-3 py-1.5 rounded-lg border border-[#eaedff] text-xs">
            <span className="text-[#4a4455] font-medium">Profissional:</span>
            <select
              aria-label="Selecionar profissional da agenda"
              value={selectedProf}
              onChange={(e) => setSelectedProf(e.target.value)}
              className="bg-transparent font-bold text-[#630ed4] outline-none cursor-pointer"
            >
              <option value="todos">Todos especialistas</option>
              {activeProfs.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Date navigation */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Week Navigation Buttons */}
          <div className="inline-flex items-center rounded-lg bg-[#f2f3ff] border border-[#eaedff] p-0.5">
            <button
              onClick={() => handleShiftWeek(-1)}
              className="px-2 py-1 text-[11px] font-semibold text-[#4a4455] hover:text-[#630ed4] hover:bg-white rounded-md transition-colors cursor-pointer"
              type="button"
              title="Semana Anterior"
            >
              ← Sem. Anterior
            </button>
            <button
              onClick={() => handleShiftWeek(1)}
              className="px-2 py-1 text-[11px] font-semibold text-[#4a4455] hover:text-[#630ed4] hover:bg-white rounded-md transition-colors cursor-pointer"
              type="button"
              title="Próxima Semana"
            >
              Próx. Semana →
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
            <button
              onClick={() => handleShiftDay(-1)}
              className="p-1 rounded-lg hover:bg-white text-slate-600 transition-colors cursor-pointer"
              type="button"
              title="Dia Anterior"
            >
              <span className="material-symbols-outlined text-[1.125rem]">chevron_left</span>
            </button>

            <div className="flex items-center gap-1.5 relative">
              <span className="material-symbols-outlined text-[#630ed4] text-base">calendar_month</span>
              <span className="font-bold text-xs sm:text-sm text-[#131b2e]">
                {currentDateObj.full}
              </span>
              <input
                type="date"
                value={selectedIsoDate}
                onChange={(e) => e.target.value && setSelectedIsoDate(e.target.value)}
                className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                title="Clique para escolher qualquer data no calendário"
              />
            </div>

            <button
              onClick={() => handleShiftDay(1)}
              className="p-1 rounded-lg hover:bg-white text-slate-600 transition-colors cursor-pointer"
              type="button"
              title="Próximo Dia"
            >
              <span className="material-symbols-outlined text-[1.125rem]">chevron_right</span>
            </button>
          </div>

          <button
            onClick={() => setSelectedIsoDate(getTodayIsoString())}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              selectedIsoDate === getTodayIsoString()
                ? 'bg-purple-100 text-purple-800 border border-purple-300'
                : 'bg-[#eaedff] text-[#630ed4] hover:bg-[#dae2fd]'
            }`}
            type="button"
          >
            Hoje
          </button>
        </div>
      </div>

      {/* Week Selector Chips (Fast Day Picker - Seg a Dom) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
        {weekDays.map((w) => {
          const countOnDay = appointments.filter((a) => isAppointmentOnDate(a, w.isoDate)).length;
          return (
            <button
              key={w.isoDate}
              type="button"
              onClick={() => setSelectedIsoDate(w.isoDate)}
              className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer relative ${
                w.isSelected
                  ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-sm scale-[1.02]'
                  : 'bg-white hover:bg-[#f2f3ff] border-[#eaedff] text-[#4a4455]'
              }`}
            >
              <span className="text-[0.6875rem] uppercase font-bold block">{w.label}</span>
              <span className="text-xs sm:text-sm font-extrabold mt-0.5 block">{w.day}</span>
              {countOnDay > 0 && (
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[0.625rem] font-black ${
                    w.isSelected ? 'bg-white text-[#7c3aed]' : 'bg-[#eaddff] text-[#630ed4]'
                  }`}
                >
                  {countOnDay} {countOnDay === 1 ? 'agendamento' : 'agendamentos'}
                </span>
              )}
            </button>
          );
        })}
      </div>


      {/* Aviso útil quando o dia selecionado está vazio, mas existem agendamentos em outras datas */}
      {currentDayAppointments.length === 0 && appointments.length > 0 && (() => {
        const sortedOther = [...appointments]
          .filter((a) => a.date && normalizeToIsoDate(a.date) !== selectedIsoDate)
          .sort((a, b) => `${normalizeToIsoDate(a.date)} ${a.time}`.localeCompare(`${normalizeToIsoDate(b.date)} ${b.time}`));
        const nextOther = sortedOther[0];
        if (!nextOther?.date) return null;
        const nextIso = normalizeToIsoDate(nextOther.date);
        const [ny, nm, nd] = nextIso.split('-');
        return (
          <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-purple-950">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#7c3aed] text-base">event_note</span>
              <span>
                Nenhum agendamento para este dia, mas você possui <strong>{appointments.length}</strong> agendamento(s) em outra(s) data(s) — próximo em{' '}
                <strong>{nd}/{nm}/{ny} às {nextOther.time}</strong> ({nextOther.clientName}).
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedIsoDate(nextIso)}
              className="px-3 py-1.5 rounded-lg bg-[#7c3aed] hover:bg-[#630ed4] text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              Ir para {nd}/{nm}
            </button>
          </div>
        );
      })()}

      {/* VISÃO 1: GRADE DIÁRIA POR PROFISSIONAL */}
      {viewMode === 'diaria' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {activeProfs.filter(
            (p) => selectedProf === 'todos' || p.name.toLowerCase().includes(selectedProf.toLowerCase())
          ).map((prof) => {
            const profAppointments = currentDayAppointments.filter((a) => {
              if (activeProfs.length === 1) return true;
              if (a.professionalId && prof.id && a.professionalId === prof.id) return true;
              if (a.professional && (
                a.professional.toLowerCase().includes(prof.name.toLowerCase()) ||
                prof.name.toLowerCase().includes(a.professional.toLowerCase())
              )) return true;
              if (
                (!a.professional || a.professional.toLowerCase().includes('qualquer') || a.professional.toLowerCase().includes('disponível') || a.professional.toLowerCase().includes('unidade')) &&
                prof.id === activeProfs[0]?.id
              ) return true;
              return false;
            });

            const profBlocks = blockedSlots.filter((b) =>
              b.professional.toLowerCase().includes(prof.name.toLowerCase()) ||
              prof.name.toLowerCase().includes(b.professional.toLowerCase())
            );

            return (
              <div
                key={prof.id}
                className="flex flex-col rounded-xl bg-white shadow-sm border border-[#eaedff] overflow-hidden"
              >
                {/* Professional Column Header */}
                <div className="p-4 bg-[#f2f3ff] border-b border-[#eaedff] flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs text-white ${prof.colorClass || 'bg-[#7c3aed]'}`}
                    >
                      {prof.initials || prof.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#131b2e] leading-snug">
                        {prof.name}
                      </h3>
                      <p className="text-[0.6875rem] text-[#4a4455] font-medium">{prof.role}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#630ed4] px-2 py-0.5 rounded-full bg-white border border-[#eaedff]">
                    {profAppointments.length} agendamentos
                  </span>
                </div>

                {/* Slots & Appointments list */}
                <div className="p-3 flex flex-col gap-2.5 min-h-[360px] bg-slate-50/50">
                  {profAppointments.length === 0 && profBlocks.length === 0 ? (
                    <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center">
                      <span className="material-symbols-outlined text-[1.75rem] text-slate-300 mb-1">event_available</span>
                      <p className="text-xs font-medium">Grade livre neste dia</p>
                      <button
                        onClick={onOpenNewAppointment}
                        className="mt-2 text-xs font-semibold text-[#630ed4] hover:underline cursor-pointer"
                      >
                        + Agendar horário
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Blocked slots */}
                      {profBlocks.map((b) => (
                        <div
                          key={b.id}
                          className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between shadow-2xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[1.125rem] text-amber-600">block</span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs">{b.time}</span>
                                <span className="text-[0.6875rem] text-amber-700 font-medium">({b.duration})</span>
                              </div>
                              <p className="text-xs font-semibold text-amber-950 mt-0.5">{b.reason}</p>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDeleteBlock(b.id)}
                            className="p-1 text-amber-700 hover:text-rose-600 rounded cursor-pointer"
                            title="Desbloquear"
                          >
                            <span className="material-symbols-outlined text-[1rem]">close</span>
                          </button>
                        </div>
                      ))}

                      {/* Appointments */}
                      {profAppointments.map((apt) => {
                        const isPastDate = currentDateObj.isoDate < getTodayIsoString();
                        const isConcluded = apt.status === 'CONCLUIDO';
                        const isCancelled = apt.status === 'CANCELADO' || apt.status === 'NAO_COMPARECEU';
                        const isPendingPast = isPastDate && !isConcluded && !isCancelled;

                        return (
                          <div
                            key={apt.id}
                            className={`p-3 rounded-lg border shadow-xs flex flex-col gap-2 hover:shadow-md transition-shadow group ${
                              isCancelled
                                ? 'bg-rose-50/30 border-rose-200 opacity-75'
                                : isConcluded
                                ? 'bg-emerald-50/20 border-emerald-200'
                                : isPendingPast
                                ? 'bg-amber-50/30 border-amber-200'
                                : 'bg-white border-[#eaedff]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-[#131b2e] flex items-center gap-1">
                                <span className="material-symbols-outlined text-[0.875rem] text-[#630ed4]">schedule</span>
                                {apt.time}
                              </span>
                              <span
                                className={`text-[0.625rem] font-bold px-2 py-0.5 rounded-full ${
                                  isConcluded
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : isCancelled
                                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                    : isPendingPast
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : apt.status === 'CONFIRMADO'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : apt.status === 'AGUARDANDO CONFIRMAÇÃO'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-[#ebddff] text-[#581db3]'
                                }`}
                              >
                                {isConcluded
                                  ? 'CONCLUÍDO'
                                  : isCancelled
                                  ? 'CANCELADO'
                                  : isPendingPast
                                  ? 'PASSADO (PENDENTE)'
                                  : apt.status}
                              </span>
                            </div>

                            <div>
                              <h4 className={`font-bold text-xs sm:text-sm text-[#131b2e] leading-tight ${isCancelled ? 'line-through text-slate-500' : ''}`}>
                                {apt.clientName}
                              </h4>
                              <p className="text-xs text-[#4a4455] mt-0.5">{apt.service}</p>

                              {(apt.isConsultation || apt.bookingModality === 'online') && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  {apt.bookingModality === 'online' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                                      <span className="material-symbols-outlined text-[0.75rem]">videocam</span>
                                      Avaliação • Online (Meet)
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                                      <span className="material-symbols-outlined text-[0.75rem]">storefront</span>
                                      Avaliação • Presencial
                                    </span>
                                  )}
                                </div>
                              )}

                              <p className="text-[0.6875rem] text-slate-400 mt-1">
                                {apt.isConsultation
                                  ? Number(apt.price) > 0
                                    ? `Taxa avaliação R$ ${Number(apt.price).toFixed(2)} • ${apt.duration || '30 min'}`
                                    : `Avaliação Gratuita • ${apt.duration || '30 min'}`
                                  : `R$ ${Number(apt.price).toFixed(2)} • ${apt.duration || '30 min'}`}
                              </p>
                            </div>

                            {apt.bookingModality === 'online' && !isCancelled && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenMeet(apt)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[0.6875rem] transition-colors cursor-pointer"
                                  title="Abrir sala do Google Meet"
                                >
                                  <span className="material-symbols-outlined text-[0.875rem]">videocam</span>
                                  Abrir Meet
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSendMeetWhatsApp(apt)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[0.6875rem] transition-colors cursor-pointer"
                                  title="Enviar link da sala do Google Meet pelo WhatsApp"
                                >
                                  <span className="material-symbols-outlined text-[0.875rem]">send</span>
                                  Enviar link Meet
                                </button>
                              </div>
                            )}

                            {/* Quick Actions Footer */}
                            <div className="flex items-center justify-between pt-2 border-t border-[#eaedff] text-xs">
                              <div className="flex items-center gap-1">
                                {!isConcluded && (
                                  <button
                                    onClick={() => handleStatusChange(apt.id, 'CONCLUIDO')}
                                    className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[0.6875rem] cursor-pointer"
                                    title="Marcar como concluído"
                                  >
                                    Concluir
                                  </button>
                                )}
                                {!isCancelled && (
                                  <button
                                    onClick={() => handleStatusChange(apt.id, 'CANCELADO')}
                                    className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[0.6875rem] cursor-pointer"
                                    title={isPastDate ? "Marcar como não compareceu / cancelar" : "Cancelar agendamento"}
                                  >
                                    {isPastDate ? 'Não compareceu' : 'Cancelar'}
                                  </button>
                                )}
                              </div>

                              {apt.clientPhone && (
                                <button
                                  onClick={() => onOpenWhatsAppChat(apt.clientPhone, apt.clientName)}
                                  className="p-1 rounded text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                  title="Abrir WhatsApp"
                                >
                                  <span className="material-symbols-outlined text-[1.125rem]">chat</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VISÃO 2: GRADE SEMANAL */}
      {viewMode === 'semanal' && (
        <div className="rounded-xl bg-white shadow-sm border border-[#eaedff] overflow-hidden animate-in fade-in duration-150">
          <div className="grid grid-cols-6 border-b border-[#eaedff] bg-[#f2f3ff] text-xs font-bold text-[#131b2e] text-center">
            {weekDays.map((w) => (
              <div
                key={w.day}
                onClick={() => {
                  setSelectedIsoDate(w.isoDate);
                }}
                className={`py-3 px-2 border-r border-[#eaedff] last:border-r-0 cursor-pointer transition-colors ${
                  w.isSelected ? 'bg-[#eaddff] text-[#630ed4] font-extrabold' : 'hover:bg-slate-100'
                }`}
              >
                <span className="block text-[0.6875rem] uppercase">{w.label}</span>
                <span className="block text-sm mt-0.5">{w.day}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-6 divide-x divide-[#eaedff] min-h-[400px] bg-slate-50/50">
            {weekDays.map((w) => {
              const dayAppointments = appointments.filter((a) => {
                if (!isAppointmentOnDate(a, w.isoDate)) return false;
                if (selectedProf !== 'todos') {
                  const profStr = a.professional || '';
                  return (
                    profStr.toLowerCase().includes(selectedProf.toLowerCase()) ||
                    selectedProf.toLowerCase().includes(profStr.toLowerCase())
                  );
                }
                return true;
              });

              const isPastCol = w.isoDate < getTodayIsoString();

              return (
                <div key={w.day} className={`p-2 flex flex-col gap-2 ${isPastCol ? 'bg-slate-50/80' : ''}`}>
                  {dayAppointments.length > 0 ? (
                    dayAppointments.map((apt) => {
                      const isConcluded = apt.status === 'CONCLUIDO';
                      const isCancelled = apt.status === 'CANCELADO' || apt.status === 'NAO_COMPARECEU';
                      const isPendingPast = isPastCol && !isConcluded && !isCancelled;

                      return (
                        <div
                          key={apt.id}
                          className={`p-2.5 rounded-lg border shadow-2xs text-xs flex flex-col gap-1 hover:border-[#7c3aed] transition-colors ${
                            isCancelled
                              ? 'bg-rose-50/40 border-rose-200 opacity-75'
                              : isConcluded
                              ? 'bg-emerald-50/40 border-emerald-200'
                              : isPendingPast
                              ? 'bg-amber-50/40 border-amber-200'
                              : 'bg-white border-[#eaedff]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-extrabold text-[#630ed4]">{apt.time}</span>
                            <span
                              className={`text-[0.625rem] font-bold px-1.5 py-0.5 rounded truncate max-w-[80px] ${
                                isConcluded
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : isCancelled
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : isPendingPast
                                  ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {isConcluded
                                ? 'Concluído'
                                : isCancelled
                                ? 'Cancelado'
                                : isPendingPast
                                ? 'Passado'
                                : apt.status}
                            </span>
                          </div>
                          <span className={`font-bold text-[#131b2e] truncate ${isCancelled ? 'line-through text-slate-400' : ''}`}>
                            {apt.clientName}
                          </span>
                          <span className="text-[0.6875rem] text-[#4a4455] truncate">{apt.service}</span>
                          {(apt.isConsultation || apt.bookingModality === 'online') && (
                            <span
                              className={`inline-flex items-center gap-1 self-start px-1.5 py-0.5 rounded text-[0.5625rem] font-bold ${
                                apt.bookingModality === 'online'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[0.6875rem]">
                                {apt.bookingModality === 'online' ? 'videocam' : 'storefront'}
                              </span>
                              {apt.bookingModality === 'online' ? 'Meet Online' : 'Avaliação'}
                            </span>
                          )}
                          <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[0.625rem] text-slate-400">
                            <span>{apt.professional?.split(' ')[0] || 'Prof.'}</span>
                            <span className="font-semibold text-slate-700">
                              {apt.isConsultation && Number(apt.price) === 0
                                ? 'Avaliação'
                                : `R$ ${Number(apt.price).toFixed(2)}`}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-[0.6875rem] text-slate-300">
                      Livre
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal de Bloqueio de Horário */}
      {isBlockModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#eaedff] flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#eaedff]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[1.25rem]">block</span>
                </div>
                <div>
                  <h3 className="font-bold text-base text-[#131b2e]">Bloquear Horário na Grade</h3>
                  <p className="text-xs text-[#7b7487]">Impedir novos agendamentos neste intervalo</p>
                </div>
              </div>
              <button
                onClick={() => setIsBlockModalOpen(false)}
                className="p-1 rounded-lg text-[#7b7487] hover:bg-[#f2f3ff]"
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveBlock} className="flex flex-col gap-4 text-xs">
              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-[#131b2e]">Profissional *</label>
                <select
                  value={blockForm.professional}
                  onChange={(e) => setBlockForm({ ...blockForm, professional: e.target.value })}
                  className="h-10 px-3 rounded-lg bg-[#f2f3ff] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                >
                  {activeProfs.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-[#131b2e]">Horário de Início *</label>
                  <select
                    value={blockForm.time}
                    onChange={(e) => setBlockForm({ ...blockForm, time: e.target.value })}
                    className="h-10 px-3 rounded-lg bg-[#f2f3ff] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                  >
                    {timeSlots.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-semibold text-[#131b2e]">Duração *</label>
                  <select
                    value={blockForm.duration}
                    onChange={(e) => setBlockForm({ ...blockForm, duration: e.target.value })}
                    className="h-10 px-3 rounded-lg bg-[#f2f3ff] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                  >
                    <option value="15 min">15 minutos</option>
                    <option value="30 min">30 minutos</option>
                    <option value="45 min">45 minutos</option>
                    <option value="60 min">1 hora (60 min)</option>
                    <option value="90 min">1h30 (90 min)</option>
                    <option value="120 min">2 horas</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-[#131b2e]">Motivo do Bloqueio *</label>
                <input
                  type="text"
                  required
                  value={blockForm.reason}
                  onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })}
                  placeholder="Ex: Almoço, Reunião de equipe, Higienização..."
                  className="h-10 px-3 rounded-lg bg-[#f2f3ff] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsBlockModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#eaedff] hover:bg-[#dae2fd] font-semibold text-[#131b2e]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 font-semibold text-white shadow-xs"
                >
                  Confirmar Bloqueio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
