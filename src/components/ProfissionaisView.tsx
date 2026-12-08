import React, { useState } from 'react';
import { Professional, Appointment, ScreenType } from '../types';
import { ProfessionalWriteInput } from '../services/catalogService';
import { useTenant } from '../context/TenantContext';

interface ProfissionaisViewProps {
  professionals?: Professional[];
  appointments?: Appointment[];
  onNavigate?: (screen: ScreenType) => void;
  onAddProfessional?: (prof: ProfessionalWriteInput) => Promise<void>;
  onUpdateProfessional?: (id: string, prof: Partial<ProfessionalWriteInput>) => Promise<void>;
  onDeleteProfessional?: (id: string) => Promise<void>;
  onTriggerToast: (msg: string) => void;
  onOpenNewAppointment: () => void;
}

export const ProfissionaisView: React.FC<ProfissionaisViewProps> = ({
  professionals = [],
  appointments = [],
  onNavigate,
  onAddProfessional,
  onUpdateProfessional,
  onDeleteProfessional,
  onTriggerToast,
  onOpenNewAppointment,
}) => {
  const { activeTenant, updateTenant } = useTenant();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProf, setEditingProf] = useState<Professional | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [specialtiesText, setSpecialtiesText] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [instagram, setInstagram] = useState('');
  const [address, setAddress] = useState('');
  const [bio, setBio] = useState('');
  const [colorClass, setColorClass] = useState('bg-purple-600');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Escala Modal State
  const [selectedProfEscala, setSelectedProfEscala] = useState<Professional | null>(null);
  const [escalaDays, setEscalaDays] = useState<string[]>(['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);
  const [escalaOpen, setEscalaOpen] = useState('08:00');
  const [escalaClose, setEscalaClose] = useState('19:00');
  const [escalaLunchStart, setEscalaLunchStart] = useState('12:00');
  const [escalaLunchEnd, setEscalaLunchEnd] = useState('13:00');
  const [escalaInterval, setEscalaInterval] = useState('30');
  const [isSavingEscala, setIsSavingEscala] = useState(false);

  const allWeekDays = [
    { label: 'Seg', full: 'Segunda' },
    { label: 'Ter', full: 'Terça' },
    { label: 'Qua', full: 'Quarta' },
    { label: 'Qui', full: 'Quinta' },
    { label: 'Sex', full: 'Sexta' },
    { label: 'Sáb', full: 'Sábado' },
    { label: 'Dom', full: 'Domingo' },
  ];

  const handleOpenEscala = (prof: Professional) => {
    setSelectedProfEscala(prof);

    // Recupera dados salvos do tenant settings (Supabase)
    const savedSchedule = activeTenant?.settings?.professionalSchedules?.[prof.id] || activeTenant?.settings?.professionalSchedules?.[prof.name];

    setEscalaDays(
      savedSchedule?.workDays ||
      activeTenant?.settings?.workDays ||
      ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
    );
    setEscalaOpen(savedSchedule?.open || activeTenant?.settings?.businessHours?.open || '08:00');
    setEscalaClose(savedSchedule?.close || activeTenant?.settings?.businessHours?.close || '19:00');
    setEscalaLunchStart(savedSchedule?.lunchStart || '12:00');
    setEscalaLunchEnd(savedSchedule?.lunchEnd || '13:00');
    setEscalaInterval(String(savedSchedule?.intervalMinutes || activeTenant?.settings?.intervalMinutes || '30'));
  };

  const toggleEscalaDay = (dayFull: string) => {
    setEscalaDays((prev) =>
      prev.includes(dayFull) ? prev.filter((d) => d !== dayFull) : [...prev, dayFull]
    );
  };

  const handleSaveEscala = async () => {
    if (!selectedProfEscala) return;
    setIsSavingEscala(true);
    try {
      const scheduleData = {
        workDays: escalaDays,
        open: escalaOpen,
        close: escalaClose,
        lunchStart: escalaLunchStart,
        lunchEnd: escalaLunchEnd,
        intervalMinutes: Number(escalaInterval) || 30,
      };

      // Persiste diretamente no Supabase via TenantContext
      if (activeTenant?.id) {
        const existingSchedules = activeTenant.settings?.professionalSchedules || {};
        await updateTenant(activeTenant.id, {
          settings: {
            ...activeTenant.settings,
            professionalSchedules: {
              ...existingSchedules,
              [selectedProfEscala.id]: scheduleData,
              [selectedProfEscala.name]: scheduleData,
            },
          },
        });
      }

      onTriggerToast(`Escala de ${selectedProfEscala.name} salva com sucesso!`);
      setSelectedProfEscala(null);
    } catch (err) {
      console.error(err);
      onTriggerToast('Erro ao salvar escala.');
    } finally {
      setIsSavingEscala(false);
    }
  };

  const colorOptions = [
    { label: 'Roxo', value: 'bg-purple-600' },
    { label: 'Âmbar', value: 'bg-amber-600' },
    { label: 'Esmeralda', value: 'bg-emerald-600' },
    { label: 'Azul', value: 'bg-blue-600' },
    { label: 'Rosa', value: 'bg-pink-600' },
    { label: 'Grafite', value: 'bg-stone-700' },
  ];

  const openCreateModal = () => {
    setEditingProf(null);
    setName('');
    setRole('');
    setRegistrationNumber('');
    setSpecialtiesText('');
    setPhone('');
    setEmail('');
    setInstagram('');
    setAddress('');
    setBio('');
    setColorClass('bg-purple-600');
    setIsModalOpen(true);
  };

  const openEditModal = (prof: Professional) => {
    setEditingProf(prof);
    setName(prof.name);
    setRole(prof.role || 'Especialista');
    setRegistrationNumber(prof.registrationNumber || '');
    setSpecialtiesText((prof.specialties || []).join(', '));
    setPhone(prof.phone || '');
    setEmail(prof.email || '');
    setInstagram(prof.instagram || '');
    setAddress(prof.address || '');
    setBio(prof.bio || '');
    setColorClass(prof.colorClass || 'bg-purple-600');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const parsedSpecialties = specialtiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: ProfessionalWriteInput = {
      name: name.trim(),
      role: role.trim() || 'Especialista',
      registrationNumber: registrationNumber.trim() || undefined,
      specialties: parsedSpecialties,
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      instagram: instagram.trim() || undefined,
      address: address.trim() || undefined,
      bio: bio.trim() || undefined,
      colorClass,
    };

    setIsSubmitting(true);
    try {
      if (editingProf) {
        if (onUpdateProfessional) {
          await onUpdateProfessional(editingProf.id, payload);
        }
        onTriggerToast(`Profissional ${name} atualizado com sucesso!`);
      } else {
        if (onAddProfessional) {
          await onAddProfessional(payload);
        }
        onTriggerToast(`Profissional ${name} cadastrado com sucesso!`);
      }

      setIsModalOpen(false);
      setEditingProf(null);
      setName('');
      setRole('');
      setRegistrationNumber('');
      setSpecialtiesText('');
      setPhone('');
      setEmail('');
      setInstagram('');
      setAddress('');
      setBio('');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar profissional.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, profName: string) => {
    if (window.confirm(`Deseja realmente desativar o profissional ${profName}?`)) {
      try {
        if (onDeleteProfessional) {
          await onDeleteProfessional(id);
        }
        onTriggerToast(`Profissional ${profName} desativado.`);
      } catch (err) {
        onTriggerToast('Erro ao desativar profissional.');
      }
    }
  };

  return (
    <div className="flex flex-col w-full gap-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#131b2e] tracking-tight">
            Equipe & Especialistas
          </h1>
          <p className="text-sm text-[#4a4455]">
            Membros e profissionais cadastrados em {activeTenant?.name || 'sua empresa'}.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7c3aed] text-white hover:bg-[#630ed4] text-xs sm:text-sm font-medium shadow-sm transition-colors"
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">badge</span>
          + Novo profissional
        </button>
      </div>

      {professionals.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-[#eaedff] text-center flex flex-col items-center justify-center">
          <div className="w-14 h-14 rounded-2xl bg-purple-50 text-[#7c3aed] flex items-center justify-center mb-3">
            <span className="material-symbols-outlined text-[2rem]">badge</span>
          </div>
          <h3 className="font-bold text-base text-[#131b2e]">Nenhum profissional cadastrado</h3>
          <p className="text-xs text-[#4a4455] max-w-sm mt-1 mb-4">
            Cadastre os membros da sua equipe para gerenciar atendimentos, comissões e escalas.
          </p>
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-semibold hover:bg-[#630ed4] transition-all"
          >
            Cadastrar primeiro profissional
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {professionals.map((prof) => {
            const todayIso = new Date().toISOString().split('T')[0];
            const profTodayApts = appointments.filter((apt) => {
              if (apt.status === 'CANCELADO' || apt.status === 'NAO_COMPARECEU') return false;
              const matchesProf =
                (apt.professionalId && apt.professionalId === prof.id) ||
                (apt.professional && apt.professional.toLowerCase().trim() === prof.name.toLowerCase().trim());
              if (!matchesProf) return false;
              return !apt.date || apt.date === todayIso;
            });

            const bookedMinutes = profTodayApts.reduce((sum, apt) => {
              const mins = parseInt(String(apt.duration || '45').replace(/\D/g, ''), 10) || 45;
              return sum + mins;
            }, 0);

            const savedSchedule =
              activeTenant?.settings?.professionalSchedules?.[prof.id] ||
              activeTenant?.settings?.professionalSchedules?.[prof.name];
            const toMinutes = (hhmm: string, fallback: number) => {
              const parts = (hhmm || '').split(':').map(Number);
              return parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1]) ? parts[0] * 60 + parts[1] : fallback;
            };
            const openMin = toMinutes(savedSchedule?.open || activeTenant?.settings?.businessHours?.open || '08:00', 480);
            const closeMin = toMinutes(savedSchedule?.close || activeTenant?.settings?.businessHours?.close || '19:00', 1140);
            const lunchStart = toMinutes(savedSchedule?.lunchStart || '12:00', 720);
            const lunchEnd = toMinutes(savedSchedule?.lunchEnd || '13:00', 780);
            const lunchDuration = lunchEnd > lunchStart ? lunchEnd - lunchStart : 0;
            const availableMinutes = Math.max(60, closeMin - openMin - lunchDuration);
            const occupancyPercent =
              profTodayApts.length === 0 ? 0 : Math.min(100, Math.round((bookedMinutes / availableMinutes) * 100));

            return (
            <div
              key={prof.id}
              className="p-5 rounded-xl bg-white border border-[#eaedff] shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow relative group"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  {prof.photo ? (
                    <img
                      src={prof.photo}
                      alt={prof.name}
                      className="w-12 h-12 rounded-full object-cover shadow-sm ring-2 ring-[#eaedff]"
                    />
                  ) : (
                    <div className={`w-12 h-12 rounded-full ${prof.colorClass || 'bg-[#7c3aed]'} text-white flex items-center justify-center font-bold text-base shadow-sm`}>
                      {prof.initials || prof.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="font-bold text-base text-[#131b2e] leading-tight">
                      {prof.name}
                    </h3>
                    <p className="text-xs text-[#4a4455] font-medium">{prof.role}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="inline-block text-[0.625rem] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                        Ativo no sistema
                      </span>
                      {prof.registrationNumber && (
                        <span className="inline-block text-[0.625rem] px-2 py-0.5 rounded-full bg-purple-50 text-[#630ed4] border border-purple-200 font-bold">
                          {prof.registrationNumber}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(prof)}
                    className="p-1 rounded text-slate-400 hover:text-[#7c3aed] hover:bg-purple-50 transition-colors cursor-pointer"
                    title="Editar profissional"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]">edit</span>
                  </button>
                  <button
                    onClick={() => handleDelete(prof.id, prof.name)}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Desativar profissional"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]">delete</span>
                  </button>
                </div>
              </div>

              {(prof.specialties?.length || prof.email || prof.instagram || prof.address) && (
                <div className="mt-3 pt-3 border-t border-[#f2f3ff] space-y-1.5 text-[11px] text-[#4a4455]">
                  {prof.specialties && prof.specialties.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {prof.specialties.slice(0, 4).map((sp, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded-md bg-[#f2f3ff] text-[#630ed4] font-semibold text-[10px]"
                        >
                          {sp}
                        </span>
                      ))}
                      {prof.specialties.length > 4 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px]">
                          +{prof.specialties.length - 4}
                        </span>
                      )}
                    </div>
                  )}
                  {prof.email && (
                    <p className="flex items-center gap-1.5 truncate">
                      <span className="material-symbols-outlined text-xs text-[#7b7487]">mail</span>
                      <span className="truncate">{prof.email}</span>
                    </p>
                  )}
                  {prof.instagram && (
                    <p className="flex items-center gap-1.5 truncate">
                      <span className="material-symbols-outlined text-xs text-[#7b7487]">alternate_email</span>
                      <span className="truncate">{prof.instagram}</span>
                    </p>
                  )}
                  {prof.address && (
                    <p className="flex items-center gap-1.5 truncate">
                      <span className="material-symbols-outlined text-xs text-[#7b7487]">location_on</span>
                      <span className="truncate">{prof.address}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="my-5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4a4455]">Atendimentos do dia</span>
                  <span className="font-bold text-[#131b2e]">{profTodayApts.length} consultas</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4a4455]">Taxa de ocupação</span>
                  <span className="font-bold text-[#630ed4]">{occupancyPercent}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#e2e7ff] overflow-hidden">
                  <div
                    className="h-full bg-[#7c3aed] rounded-full transition-all duration-300"
                    style={{ width: `${occupancyPercent}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[#eaedff]">
                <button
                  onClick={onOpenNewAppointment}
                  className="flex-1 py-1.5 px-3 rounded-lg bg-[#eaedff] hover:bg-[#dae2fd] text-[#630ed4] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Agendar
                </button>
                <button
                  onClick={() => handleOpenEscala(prof)}
                  className="flex-1 py-1.5 px-3 rounded-lg bg-[#f2f3ff] hover:bg-[#eaedff] text-[#131b2e] text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1"
                >
                  <span className="material-symbols-outlined text-sm text-[#7c3aed]">calendar_month</span>
                  Ver escala
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Modal de Escala do Profissional */}
      {selectedProfEscala && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setSelectedProfEscala(null)}
        >
          <div
            className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 bg-gradient-to-r from-[#f7f8ff] via-[#f2f3ff] to-purple-50 border-b border-[#eaedff] flex items-center justify-between">
              <div className="flex items-center gap-3">
                {selectedProfEscala.photo ? (
                  <img
                    src={selectedProfEscala.photo}
                    alt={selectedProfEscala.name}
                    className="w-12 h-12 rounded-2xl object-cover shadow-sm ring-2 ring-purple-200"
                  />
                ) : (
                  <div className={`w-12 h-12 rounded-2xl ${selectedProfEscala.colorClass || 'bg-[#7c3aed]'} text-white flex items-center justify-center font-bold text-lg shadow-sm`}>
                    {selectedProfEscala.initials || selectedProfEscala.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-lg text-[#131b2e]">
                      Escala & Horários: {selectedProfEscala.name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-bold bg-emerald-100 text-emerald-800">
                      Ativo
                    </span>
                  </div>
                  <p className="text-xs text-[#4a4455] mt-0.5">
                    {selectedProfEscala.role} • Defina os dias de trabalho, turnos e pausas
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedProfEscala(null)}
                className="p-1.5 rounded-xl hover:bg-white text-[#7b7487] hover:text-[#131b2e] transition-colors"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            {/* Modal Content Scrollable */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Seção 1: Dias da Semana */}
              <div>
                <label className="block text-xs font-bold text-[#131b2e] uppercase tracking-wider mb-2">
                  Dias de Atendimento na Semana
                </label>
                <div className="grid grid-cols-7 gap-2">
                  {allWeekDays.map((d) => {
                    const isSelected = escalaDays.includes(d.full);
                    return (
                      <button
                        key={d.full}
                        type="button"
                        onClick={() => toggleEscalaDay(d.full)}
                        className={`py-2.5 px-1 rounded-xl text-xs font-bold transition-all flex flex-col items-center justify-center gap-0.5 cursor-pointer border ${
                          isSelected
                            ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-sm'
                            : 'bg-[#f8f9fa] text-[#7b7487] border-[#eaedff] hover:bg-[#eaedff]'
                        }`}
                      >
                        <span>{d.label}</span>
                        <span className="text-[0.55rem] uppercase opacity-80">
                          {isSelected ? 'Atende' : 'Folga'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Seção 2: Horários do Turno & Intervalo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-[#f8f9fa] border border-[#eaedff]">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1.5 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#7c3aed]">schedule</span>
                    Horário de Expediente
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <span className="text-[0.625rem] text-[#7b7487] block mb-0.5">Entrada</span>
                      <input
                        type="time"
                        value={escalaOpen}
                        onChange={(e) => setEscalaOpen(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-[#131b2e] bg-white focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                    <span className="text-xs text-[#7b7487] mt-3">até</span>
                    <div className="flex-1">
                      <span className="text-[0.625rem] text-[#7b7487] block mb-0.5">Saída</span>
                      <input
                        type="time"
                        value={escalaClose}
                        onChange={(e) => setEscalaClose(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-[#131b2e] bg-white focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1.5 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#7c3aed]">restaurant</span>
                    Pausa para Almoço / Intervalo
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <span className="text-[0.625rem] text-[#7b7487] block mb-0.5">Início da Pausa</span>
                      <input
                        type="time"
                        value={escalaLunchStart}
                        onChange={(e) => setEscalaLunchStart(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-[#131b2e] bg-white focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                    <span className="text-xs text-[#7b7487] mt-3">até</span>
                    <div className="flex-1">
                      <span className="text-[0.625rem] text-[#7b7487] block mb-0.5">Retorno</span>
                      <input
                        type="time"
                        value={escalaLunchEnd}
                        onChange={(e) => setEscalaLunchEnd(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-[#131b2e] bg-white focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Seção 3: Próximos Agendamentos / Ocupação */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-[#131b2e] uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[#7c3aed]">event_available</span>
                    Agendamentos Marcados com {selectedProfEscala.name}
                  </label>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProfEscala(null);
                        onNavigate('agenda');
                      }}
                      className="text-xs font-bold text-[#7c3aed] hover:text-[#630ed4] flex items-center gap-0.5 cursor-pointer"
                    >
                      Ver na Agenda Completa
                      <span className="material-symbols-outlined text-xs">arrow_forward</span>
                    </button>
                  )}
                </div>

                {(() => {
                  const profApts = appointments.filter(
                    (a) =>
                      a.professional === selectedProfEscala.name ||
                      (a.professional && a.professional.toLowerCase().includes(selectedProfEscala.name.toLowerCase()))
                  );

                  if (profApts.length === 0) {
                    return (
                      <div className="p-6 rounded-2xl bg-[#f8f9fa] border border-[#eaedff] text-center flex flex-col items-center justify-center">
                        <span className="material-symbols-outlined text-3xl text-emerald-500 mb-1">event_seat</span>
                        <p className="text-xs font-semibold text-[#131b2e]">Sem agendamentos no momento</p>
                        <p className="text-[0.6875rem] text-[#7b7487] mt-0.5">
                          A grade deste especialista está livre para novos horários e agendamentos online.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {profApts.slice(0, 5).map((apt) => (
                        <div
                          key={apt.id}
                          className="p-3 rounded-xl bg-white border border-[#eaedff] flex items-center justify-between hover:border-purple-200 transition-colors"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-purple-50 text-[#7c3aed] flex items-center justify-center font-bold text-xs">
                              {apt.time || '09:00'}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-[#131b2e]">{apt.clientName}</p>
                              <p className="text-[0.6875rem] text-[#7b7487]">
                                {apt.service} • {apt.date || 'Hoje'}
                              </p>
                            </div>
                          </div>
                          <span className={`text-[0.625rem] px-2 py-0.5 rounded-full font-bold ${
                            apt.status === 'CONCLUÍDO'
                              ? 'bg-emerald-100 text-emerald-800'
                              : apt.status === 'CONFIRMADO'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}>
                            {apt.status || 'AGENDADO'}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-[#f8f9fa] border-t border-[#eaedff] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedProfEscala(null);
                  onOpenNewAppointment();
                }}
                className="px-4 py-2 rounded-xl bg-[#eaedff] hover:bg-[#dae2fd] text-[#630ed4] text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">add_circle</span>
                Novo Agendamento
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedProfEscala(null)}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-[#eaedff] text-[#131b2e] text-xs font-semibold cursor-pointer transition-colors"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={handleSaveEscala}
                  disabled={isSavingEscala}
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                >
                  {isSavingEscala ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                      Salvando...
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-sm">check</span>
                      Salvar Escala
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Novo / Editar Profissional */}
      {isModalOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-[#f2f3ff] border-b border-[#eaedff] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#7c3aed] text-white flex items-center justify-center">
                  <span className="material-symbols-outlined text-[1.25rem]">badge</span>
                </div>
                <div>
                  <h2 className="font-bold text-base text-[#131b2e]">
                    {editingProf ? 'Editar Profissional' : 'Novo Profissional'}
                  </h2>
                  <p className="text-xs text-[#4a4455]">
                    {editingProf ? 'Atualize o perfil completo do especialista' : 'Cadastre os dados profissionais, registro e contato'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white text-[#7b7487] hover:text-[#131b2e] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Dra. Mariana Silva / Carlos Barbeiro"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Cargo / Função *
                  </label>
                  <input
                    type="text"
                    required
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="Ex: Dermatologista / Biomédico / Barbeiro"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Matrícula / Registro (CRM, CRO, CRBM...)
                  </label>
                  <input
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder="Ex: CRM-SP 123456"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Cor de Destaque
                  </label>
                  <select
                    value={colorClass}
                    onChange={(e) => setColorClass(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white cursor-pointer"
                  >
                    {colorOptions.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                  Especialidades (separe por vírgula)
                </label>
                <input
                  type="text"
                  value={specialtiesText}
                  onChange={(e) => setSpecialtiesText(e.target.value)}
                  placeholder="Ex: Harmonização Facial, Botox, Bioestimulador, Laser"
                  className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    WhatsApp / Telefone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+55 11 99999-9999"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    E-mail Profissional
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contato@profissional.com.br"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Instagram
                  </label>
                  <input
                    type="text"
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    placeholder="@dr.exemplo"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Endereço / Sala de Atendimento
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Ex: Av. Paulista, 1000 - Sala 42"
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                  Resumo / Bio Profissional (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Breve descrição da formação e experiência do profissional..."
                  className="w-full p-2.5 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#f2f3ff] hover:bg-[#eaedff] text-[#131b2e] text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-lg bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Salvando...' : editingProf ? 'Atualizar Profissional' : 'Salvar Profissional'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
