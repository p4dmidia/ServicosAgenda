import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Appointment, ServiceItem, Professional, Client } from '../types';

interface NewAppointmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddAppointment: (apt: Appointment) => Promise<void> | void;
  services?: ServiceItem[];
  professionals?: Professional[];
  clients?: Client[];
}

const MODAL_TIME_SLOTS = [
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
  '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00',
];

function getSmartDefaultDateTime(): { date: string; time: string } {
  const now = new Date();
  const formatIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const currentMins = now.getHours() * 60 + now.getMinutes();
  const nextSlot = MODAL_TIME_SLOTS.find((slot) => {
    const [h, m] = slot.split(':').map(Number);
    return h * 60 + m > currentMins + 5;
  });

  if (nextSlot) {
    return { date: formatIso(now), time: nextSlot };
  }

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  return { date: formatIso(tomorrow), time: '09:00' };
}

export const NewAppointmentModal: React.FC<NewAppointmentModalProps> = ({
  isOpen,
  onClose,
  onAddAppointment,
  services = [],
  professionals = [],
  clients = [],
}) => {
  const initialDt = getSmartDefaultDateTime();
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('+55 ');
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const clientFieldRef = useRef<HTMLDivElement>(null);
  const [service, setService] = useState('');
  const [professional, setProfessional] = useState('');
  const [date, setDate] = useState<string>(initialDt.date);
  const [time, setTime] = useState<string>(initialDt.time);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const filteredClients = useMemo(() => {
    const query = clientName.trim().toLowerCase();
    const queryDigits = query.replace(/\D/g, '');
    if (!query) return clients.slice(0, 8);
    return clients
      .filter((c) => {
        const nameMatch = c.name.toLowerCase().includes(query);
        const phoneMatch =
          queryDigits.length >= 2 &&
          (c.phone || '').replace(/\D/g, '').includes(queryDigits);
        return nameMatch || phoneMatch;
      })
      .slice(0, 8);
  }, [clients, clientName]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        clientFieldRef.current &&
        !clientFieldRef.current.contains(event.target as Node)
      ) {
        setShowClientSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Reset form & smart next available slot whenever modal opens
  useEffect(() => {
    if (isOpen) {
      const smart = getSmartDefaultDateTime();
      setDate(smart.date);
      setTime(smart.time);
      setSubmitError(null);
      setIsSubmitting(false);
      setShowClientSuggestions(false);
      if (services.length > 0 && !services.some((s) => s.name === service)) {
        setService(services[0].name);
      }
      if (professionals.length > 0 && !professionals.some((p) => p.name === professional)) {
        setProfessional(professionals[0].name);
      }
    }
  }, [isOpen, services, professionals]);

  const handleSelectExistingClient = (client: Client) => {
    setSelectedClientId(client.id);
    setClientName(client.name);
    setClientPhone(client.phone && client.phone.trim() ? client.phone : '+55 ');
    setShowClientSuggestions(false);
  };

  const handleClearSelectedClient = () => {
    setSelectedClientId(null);
    setClientName('');
    setClientPhone('+55 ');
    setShowClientSuggestions(true);
  };

  useEffect(() => {
    if (services.length > 0 && !service) {
      setService(services[0].name);
    }
  }, [services, service]);

  useEffect(() => {
    if (professionals.length > 0 && !professional) {
      setProfessional(professionals[0].name);
    }
  }, [professionals, professional]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!clientName.trim()) {
      setSubmitError('Informe o nome do cliente.');
      return;
    }

    const matchedService = services.find((s) => s.name === service) || services[0];
    const matchedProf = professionals.find((p) => p.name === professional) || professionals[0];
    const srvName = service || matchedService?.name || 'Procedimento Geral';
    const profName = professional || matchedProf?.name || 'Especialista';

    const newApt: Appointment = {
      id: `apt-${Date.now()}`,
      date,
      time,
      clientId: selectedClientId || undefined,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      clientInitials: clientName
        .trim()
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase(),
      serviceId: matchedService?.id,
      service: srvName,
      professionalId: matchedProf?.id,
      professional: profName,
      status: 'CONFIRMADO',
      price: matchedService?.price ?? 0,
      duration: matchedService?.duration || '30 min',
      notes: notes.trim() || undefined,
    };

    setIsSubmitting(true);
    try {
      await onAddAppointment(newApt);
      setSelectedClientId(null);
      setClientName('');
      setClientPhone('+55 ');
      setNotes('');
      setShowClientSuggestions(false);
      setSubmitError(null);
      onClose();
    } catch (err: any) {
      const cleanMsg = (err?.message || 'Não foi possível salvar o agendamento no banco de dados.')
        .replace('HORARIO_INDISPONIVEL:', '')
        .trim();
      setSubmitError(cleanMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      id="modal-novo-agendamento-backdrop"
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        id="modal-novo-agendamento-content"
        className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto"
      >
        <div className="p-5 bg-[#f2f3ff] border-b border-[#eaedff] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#7c3aed] text-white flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.25rem]">calendar_month</span>
            </div>
            <div>
              <h2 className="font-bold text-base text-[#131b2e]">Novo Agendamento</h2>
              <p className="text-xs text-[#4a4455]">Preencha os dados do cliente e horário</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white text-[#7b7487] hover:text-[#131b2e] transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[1.25rem]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          {submitError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
              <span className="material-symbols-outlined text-rose-600 text-base shrink-0">error</span>
              <span>{submitError}</span>
            </div>
          )}

          <div ref={clientFieldRef} className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#131b2e]">
                Nome do Cliente *
              </label>
              {selectedClientId ? (
                <button
                  type="button"
                  onClick={handleClearSelectedClient}
                  className="text-[11px] font-semibold text-[#630ed4] hover:underline cursor-pointer"
                >
                  Trocar / Novo cliente
                </button>
              ) : (
                clients.length > 0 && (
                  <span className="text-[11px] text-[#7b7487]">
                    {clients.length} cliente(s) cadastrado(s)
                  </span>
                )
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                required
                autoComplete="off"
                value={clientName}
                onFocus={() => setShowClientSuggestions(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setClientName(val);
                  if (selectedClientId) {
                    setSelectedClientId(null);
                  }
                  setShowClientSuggestions(true);
                }}
                placeholder={
                  clients.length > 0
                    ? 'Busque um cliente cadastrado ou digite um novo nome...'
                    : 'Ex: Vanessa Guimarães'
                }
                className="w-full h-10 pl-3 pr-9 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] focus:ring-2 focus:ring-[#7c3aed]/20"
              />
              <span className="material-symbols-outlined text-[#7b7487] text-[1.125rem] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                {selectedClientId ? 'how_to_reg' : 'person_search'}
              </span>
            </div>

            {showClientSuggestions && filteredClients.length > 0 && !selectedClientId && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 bg-white rounded-xl border border-[#eaedff] shadow-xl max-h-52 overflow-y-auto py-1">
                <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#7b7487] bg-[#f8f9ff] border-b border-[#eaedff]">
                  Clientes já cadastrados
                </div>
                {filteredClients.map((client) => (
                  <button
                    key={client.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectExistingClient(client);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[#f2f3ff] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-[#eaedff] text-[#630ed4] text-[11px] font-bold flex items-center justify-center shrink-0">
                        {client.initials || client.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#131b2e] truncate">{client.name}</p>
                        <p className="text-[11px] text-[#7b7487] truncate">
                          {client.phone || 'Sem telefone'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-[#630ed4] bg-[#f2f3ff] px-2 py-0.5 rounded-full shrink-0">
                      Selecionar
                    </span>
                  </button>
                ))}
              </div>
            )}

            {selectedClientId ? (
              <p className="mt-1.5 text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">check_circle</span>
                Cliente cadastrado selecionado — nome e telefone preenchidos automaticamente.
              </p>
            ) : (
              clientName.trim().length > 1 && (
                <p className="mt-1.5 text-[11px] text-[#630ed4] font-medium flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">person_add</span>
                  Novo cliente: será cadastrado automaticamente na tela de Clientes ao confirmar.
                </p>
              )
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-[#131b2e] block mb-1">
              WhatsApp / Celular *
            </label>
            <input
              type="text"
              required
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              placeholder="+55 11 99999-9999"
              className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] focus:ring-2 focus:ring-[#7c3aed]/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                Procedimento *
              </label>
              {services.length === 0 ? (
                <input
                  type="text"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  placeholder="Nome do procedimento"
                  className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e]"
                />
              ) : (
                <select
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white cursor-pointer"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} (R$ {s.price})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                Profissional *
              </label>
              {professionals.length === 0 ? (
                <input
                  type="text"
                  value={professional}
                  onChange={(e) => setProfessional(e.target.value)}
                  placeholder="Nome do profissional"
                  className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e]"
                />
              ) : (
                <select
                  value={professional}
                  onChange={(e) => setProfessional(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white cursor-pointer"
                >
                  {professionals.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name} - {p.role}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                Data do Agendamento *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white cursor-pointer"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                Horário *
              </label>
              <select
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white cursor-pointer"
              >
                {MODAL_TIME_SLOTS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#131b2e] block mb-1">
              Notificação WhatsApp
            </label>
            <div className="h-10 flex items-center gap-2 px-3 rounded-lg bg-[#f2f3ff] text-xs text-[#4a4455]">
              <span className="material-symbols-outlined text-emerald-600 text-[1.125rem]">check_circle</span>
              <span>Disparo automático no WhatsApp do cliente ativado</span>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#131b2e] block mb-1">
              Observações (Opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Primeira visita, preferência por corte na tesoura..."
              className="w-full p-2.5 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#eaedff]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#4a4455] hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-sm">
                {isSubmitting ? 'progress_activity' : 'check'}
              </span>
              {isSubmitting ? 'Salvando...' : 'Confirmar Agendamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
