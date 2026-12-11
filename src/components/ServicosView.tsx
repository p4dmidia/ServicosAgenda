import React, { useState } from 'react';
import { BookingModality, PricingMode, ServiceItem } from '../types';
import { useTenant } from '../context/TenantContext';

interface ServicosViewProps {
  services?: ServiceItem[];
  onAddService?: (service: Omit<ServiceItem, 'id' | 'tenantId'>) => Promise<void>;
  onUpdateService?: (id: string, service: Partial<Omit<ServiceItem, 'id' | 'tenantId'>>) => Promise<void>;
  onDeleteService?: (id: string) => Promise<void>;
  onOpenNewAppointment: () => void;
  onTriggerToast: (msg: string) => void;
}

export const ServicosView: React.FC<ServicosViewProps> = ({
  services = [],
  onAddService,
  onUpdateService,
  onDeleteService,
  onOpenNewAppointment,
  onTriggerToast,
}) => {
  const { activeTenant } = useTenant();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Geral');
  const [duration, setDuration] = useState('30 min');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [pricingMode, setPricingMode] = useState<PricingMode>('fixed');
  const [consultationModalities, setConsultationModalities] = useState<BookingModality[]>(['presencial', 'online']);
  const [consultationFee, setConsultationFee] = useState('0');
  const [onlineMeetingUrl, setOnlineMeetingUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const categories = ['Geral', 'Cabelo', 'Barba', 'Facial', 'Corporal', 'Estética Avançada', 'Combos', 'Tratamentos'];

  const toggleModality = (mod: BookingModality) => {
    setConsultationModalities((prev) => {
      if (prev.includes(mod)) {
        return prev.length > 1 ? prev.filter((m) => m !== mod) : prev;
      }
      return [...prev, mod];
    });
  };

  const openCreateModal = () => {
    setEditingService(null);
    setName('');
    setCategory('Geral');
    setDuration('30 min');
    setPrice('');
    setDescription('');
    setPricingMode(activeTenant?.settings?.defaultPricingMode || 'fixed');
    setConsultationModalities(
      activeTenant?.settings?.defaultConsultationModalities &&
        activeTenant.settings.defaultConsultationModalities.length > 0
        ? activeTenant.settings.defaultConsultationModalities
        : ['presencial', 'online']
    );
    setConsultationFee('0');
    setOnlineMeetingUrl(activeTenant?.settings?.defaultMeetingUrl || '');
    setIsModalOpen(true);
  };

  const openEditModal = (srv: ServiceItem) => {
    setEditingService(srv);
    setName(srv.name);
    setCategory(srv.category || 'Geral');
    setDuration(srv.duration || '30 min');
    setPrice(String(srv.price || ''));
    setDescription(srv.description || '');
    setPricingMode(srv.pricingMode || 'fixed');
    setConsultationModalities(
      srv.consultationModalities && srv.consultationModalities.length > 0
        ? srv.consultationModalities
        : ['presencial']
    );
    setConsultationFee(String(srv.consultationFee ?? 0));
    setOnlineMeetingUrl(srv.onlineMeetingUrl || '');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (pricingMode === 'fixed' && !price) return;

    const parsedPrice =
      pricingMode === 'consultation'
        ? parseFloat(consultationFee.replace(',', '.')) || 0
        : parseFloat(price.replace(',', '.')) || 0;

    const payload: Omit<ServiceItem, 'id' | 'tenantId'> = {
      name: name.trim(),
      category: category.trim() || 'Geral',
      duration: duration.trim() || '30 min',
      price: parsedPrice,
      description: description.trim() || '',
      pricingMode,
      consultationModalities:
        pricingMode === 'consultation' ? consultationModalities : ['presencial'],
      consultationFee:
        pricingMode === 'consultation' ? parseFloat(consultationFee.replace(',', '.')) || 0 : 0,
      onlineMeetingUrl:
        pricingMode === 'consultation' && consultationModalities.includes('online')
          ? onlineMeetingUrl.trim() || undefined
          : undefined,
    };

    setIsSubmitting(true);
    try {
      if (editingService) {
        if (onUpdateService) {
          await onUpdateService(editingService.id, payload);
        }
        onTriggerToast(`Serviço ${name} atualizado com sucesso!`);
      } else {
        if (onAddService) {
          await onAddService(payload);
        }
        onTriggerToast(`Serviço ${name} cadastrado no banco de dados!`);
      }

      setIsModalOpen(false);
      setEditingService(null);
      setName('');
      setCategory('Geral');
      setDuration('30 min');
      setPrice('');
      setDescription('');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar serviço.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, srvName: string) => {
    if (window.confirm(`Deseja realmente excluir o serviço ${srvName}?`)) {
      try {
        if (onDeleteService) {
          await onDeleteService(id);
        }
        onTriggerToast(`Serviço ${srvName} excluído do banco de dados.`);
      } catch (err) {
        onTriggerToast('Erro ao excluir serviço.');
      }
    }
  };

  return (
    <div className="flex flex-col w-full gap-6 pb-10">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#131b2e] tracking-tight">
            Catálogo de Procedimentos & Serviços
          </h1>
          <p className="text-sm text-[#4a4455]">
            Serviços e preços cadastrados para {activeTenant?.name || 'sua empresa'}.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7c3aed] text-white hover:bg-[#630ed4] text-xs sm:text-sm font-medium shadow-sm transition-colors cursor-pointer"
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">add</span>
          + Novo procedimento
        </button>
      </div>

      {services.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-[#eaedff] text-center flex flex-col items-center justify-center">
          <div className="w-14 h-14 rounded-2xl bg-purple-50 text-[#7c3aed] flex items-center justify-center mb-3">
            <span className="material-symbols-outlined text-[2rem]">spa</span>
          </div>
          <h3 className="font-bold text-base text-[#131b2e]">Nenhum serviço cadastrado ainda</h3>
          <p className="text-xs text-[#4a4455] max-w-sm mt-1 mb-4">
            Adicione os procedimentos que sua empresa oferece para liberar o agendamento online e presencial.
          </p>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-semibold hover:bg-[#630ed4] transition-all cursor-pointer"
          >
            Cadastrar primeiro serviço
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {services.map((srv) => (
            <div
              key={srv.id}
              className="p-5 rounded-xl bg-white border border-[#eaedff] shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow relative group"
            >
              <div>
                <div className="flex items-center justify-between pb-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#eaedff] text-[#630ed4] text-xs font-semibold">
                    {srv.category}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#7b7487] flex items-center gap-1">
                      <span className="material-symbols-outlined text-[1rem]">schedule</span>
                      {srv.duration}
                    </span>
                    <button
                      onClick={() => openEditModal(srv)}
                      className="p-1 rounded text-slate-400 hover:text-[#7c3aed] hover:bg-purple-50 transition-colors cursor-pointer"
                      title="Editar serviço"
                    >
                      <span className="material-symbols-outlined text-[1rem]">edit</span>
                    </button>
                    <button
                      onClick={() => handleDelete(srv.id, srv.name)}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Excluir serviço"
                    >
                      <span className="material-symbols-outlined text-[1rem]">delete</span>
                    </button>
                  </div>
                </div>

                <h3 className="text-base font-bold text-[#131b2e] mt-1 leading-snug">
                  {srv.name}
                </h3>
                <p className="text-xs text-[#4a4455] mt-2 leading-relaxed">
                  {srv.description || 'Procedimento cadastrado no sistema.'}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-[#eaedff] flex items-center justify-between gap-2">
                <div>
                  {srv.pricingMode === 'consultation' ? (
                    <>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-[#630ed4] border border-purple-200 text-[10px] font-bold">
                        Sob consulta / Avaliação
                      </span>
                      <div className="flex flex-wrap items-center gap-1 mt-1 text-[10px] font-semibold text-[#4a4455]">
                        {(srv.consultationModalities || ['presencial']).includes('presencial') && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">Presencial</span>
                        )}
                        {(srv.consultationModalities || []).includes('online') && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">Online (Meet)</span>
                        )}
                        {(srv.consultationFee || 0) > 0 ? (
                          <span className="text-[#131b2e]">
                            • Taxa R$ {(srv.consultationFee || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span className="text-emerald-700">• Avaliação gratuita</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="text-[0.6875rem] text-[#7b7487] block">Valor base</span>
                      <span className="text-lg font-bold text-[#131b2e]">
                        R$ {srv.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </>
                  )}
                </div>

                <button
                  onClick={onOpenNewAppointment}
                  className="px-3.5 py-1.5 rounded-lg bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer shrink-0"
                >
                  {srv.pricingMode === 'consultation' ? 'Agendar avaliação' : 'Agendar'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Novo / Editar Serviço */}
      {isModalOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-[#f2f3ff] border-b border-[#eaedff] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#7c3aed] text-white flex items-center justify-center">
                  <span className="material-symbols-outlined text-[1.25rem]">spa</span>
                </div>
                <div>
                  <h2 className="font-bold text-base text-[#131b2e]">
                    {editingService ? 'Editar Procedimento' : 'Novo Procedimento'}
                  </h2>
                  <p className="text-xs text-[#4a4455]">
                    {editingService ? 'Atualize as informações do serviço' : 'Cadastre um serviço no catálogo'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white text-[#7b7487] hover:text-[#131b2e]"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 overflow-y-auto flex-1">
              <div>
                <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                  Nome do Procedimento / Serviço *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Corte de Cabelo / Limpeza de Pele"
                  className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                    Duração
                  </label>
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] text-xs sm:text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed] bg-white"
                  >
                    {['15 min', '30 min', '40 min', '45 min', '60 min', '75 min', '90 min', '120 min'].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Modo de Precificação: Preço Visível vs Sob Consulta / Avaliação */}
              <div className="p-3.5 rounded-xl bg-[#f8f9ff] border border-[#eaedff] space-y-3">
                <label className="text-xs font-bold text-[#131b2e] block">
                  Como exibir no Agendamento Online?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPricingMode('fixed')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      pricingMode === 'fixed'
                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                        : 'bg-white text-[#131b2e] border-[#cbd5e1] hover:border-[#7c3aed]'
                    }`}
                  >
                    <p className="text-xs font-bold">Preço Visível (R$)</p>
                    <p className={`text-[10px] mt-0.5 ${pricingMode === 'fixed' ? 'text-purple-100' : 'text-[#7b7487]'}`}>
                      Agendamento direto
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPricingMode('consultation')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      pricingMode === 'consultation'
                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                        : 'bg-white text-[#131b2e] border-[#cbd5e1] hover:border-[#7c3aed]'
                    }`}
                  >
                    <p className="text-xs font-bold">Sob Consulta / Avaliação</p>
                    <p className={`text-[10px] mt-0.5 ${pricingMode === 'consultation' ? 'text-purple-100' : 'text-[#7b7487]'}`}>
                      Orçamento na consulta
                    </p>
                  </button>
                </div>

                {pricingMode === 'fixed' ? (
                  <div>
                    <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                      Preço (R$) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder="Ex: 65.00"
                      className="w-full h-10 px-3 rounded-lg border border-[#cbd5e1] bg-white text-sm text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                    />
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div>
                      <span className="text-xs font-semibold text-[#131b2e] block mb-1.5">
                        Modalidades aceitas na consulta de avaliação:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => toggleModality('presencial')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                            consultationModalities.includes('presencial')
                              ? 'bg-purple-100 text-[#630ed4] border-purple-300'
                              : 'bg-white text-slate-500 border-slate-200'
                          }`}
                        >
                          <span className="material-symbols-outlined text-sm">storefront</span>
                          Presencial
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleModality('online')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                            consultationModalities.includes('online')
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-white text-slate-500 border-slate-200'
                          }`}
                        >
                          <span className="material-symbols-outlined text-sm">videocam</span>
                          Online (Google Meet)
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                          Taxa de Avaliação (R$ 0 = Gratuita)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={consultationFee}
                          onChange={(e) => setConsultationFee(e.target.value)}
                          placeholder="0.00"
                          className="w-full h-9 px-3 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                        />
                      </div>

                      {consultationModalities.includes('online') && (
                        <div>
                          <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                            Link Google Meet (Opcional)
                          </label>
                          <input
                            type="url"
                            value={onlineMeetingUrl}
                            onChange={(e) => setOnlineMeetingUrl(e.target.value)}
                            placeholder="https://meet.google.com/..."
                            className="w-full h-9 px-3 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-[#131b2e] block mb-1">
                  Descrição (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalhes sobre o procedimento..."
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
                  {isSubmitting ? 'Salvando...' : editingService ? 'Atualizar Procedimento' : 'Salvar Procedimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
