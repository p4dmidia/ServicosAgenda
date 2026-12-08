import React, { useState, useEffect, useMemo } from 'react';
import { useTenant } from '../context/TenantContext';
import { useAuth } from '../context/AuthContext';
import { ScreenType } from '../types';
import {
  SupportTicketItem,
  fetchSupportTicketsFromSupabase,
  createSupportTicketInSupabase,
} from '../services/supportService';
import {
  ONBOARDING_GUIDE_STEPS,
  ONBOARDING_PHASES,
  OnboardingLiveContext,
  OnboardingPhaseId,
} from '../data/onboardingGuideData';
import { OnboardingTourController } from '../hooks/useOnboardingTour';
import { canAccessScreen } from '../utils/permissions';

interface AjudaSuporteViewProps {
  onTriggerToast: (msg: string) => void;
  onOpenWhatsAppChat?: (phone?: string, name?: string) => void;
  onNavigate?: (screen: ScreenType) => void;
  tour?: OnboardingTourController;
  liveContext?: OnboardingLiveContext;
}

export const AjudaSuporteView: React.FC<AjudaSuporteViewProps> = ({
  onTriggerToast,
  onOpenWhatsAppChat,
  onNavigate,
  tour,
  liveContext,
}) => {
  const { activeTenant } = useTenant();
  const { user, isSuperAdmin, activeMembership } = useAuth();

  const [activeTab, setActiveTab] = useState<'biblioteca' | 'suporte'>('biblioteca');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhase, setSelectedPhase] = useState<'todas' | OnboardingPhaseId>('todas');
  const [expandedStepIds, setExpandedStepIds] = useState<string[]>([
    'step-configuracoes',
    'step-servicos',
    'step-profissionais',
  ]);

  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);

  useEffect(() => {
    if (!activeTenant?.id) {
      setTickets([]);
      return;
    }
    let isMounted = true;
    fetchSupportTicketsFromSupabase(activeTenant.id)
      .then((list) => {
        if (isMounted) setTickets(list);
      })
      .catch((err) => {
        console.error('Erro ao carregar chamados:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [activeTenant?.id]);

  const safeLiveContext: OnboardingLiveContext = useMemo(
    () =>
      liveContext || {
        tenant: activeTenant,
        servicesCount: 0,
        professionalsCount: 0,
        clientsCount: 0,
        appointmentsCount: 0,
      },
    [liveContext, activeTenant]
  );

  const accessibleSteps = useMemo(() => {
    if (tour?.steps && tour.steps.length > 0) return tour.steps;
    return ONBOARDING_GUIDE_STEPS.filter((s) =>
      canAccessScreen(s.screen, activeMembership?.role, activeMembership?.permissions, isSuperAdmin)
    );
  }, [tour?.steps, activeMembership?.role, activeMembership?.permissions, isSuperAdmin]);

  const checkableSteps = useMemo(
    () => accessibleSteps.filter((s) => Boolean(s.checkCompletion)),
    [accessibleSteps]
  );
  const completedChecksCount = useMemo(
    () => checkableSteps.filter((s) => s.checkCompletion?.(safeLiveContext).done).length,
    [checkableSteps, safeLiveContext]
  );
  const setupPercent =
    checkableSteps.length > 0 ? Math.round((completedChecksCount / checkableSteps.length) * 100) : 0;

  const filteredSteps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accessibleSteps.filter((step) => {
      if (selectedPhase !== 'todas' && step.phase !== selectedPhase) return false;
      if (!q) return true;
      return (
        step.title.toLowerCase().includes(q) ||
        step.shortTitle.toLowerCase().includes(q) ||
        step.summary.toLowerCase().includes(q) ||
        step.whyOrderMatters.toLowerCase().includes(q) ||
        step.proTip.toLowerCase().includes(q) ||
        step.whatToFill.some((line) => line.toLowerCase().includes(q)) ||
        step.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [accessibleSteps, searchQuery, selectedPhase]);

  const toggleExpandStep = (id: string) => {
    setExpandedStepIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleExpandAll = () => {
    setExpandedStepIds(filteredSteps.map((s) => s.id));
  };

  const handleCollapseAll = () => {
    setExpandedStepIds([]);
  };

  const handleOpenSupportWhatsApp = () => {
    const msg = `Olá suporte P4D Mídia! Sou da ${activeTenant?.name || 'minha empresa'} e preciso de ajuda com o sistema Serviços Agenda.`;
    navigator.clipboard?.writeText(msg);
    if (onOpenWhatsAppChat) {
      onOpenWhatsAppChat('+55 11 99999-0000', 'Suporte P4D Mídia');
    }
    onTriggerToast('Canal do suporte acionado via WhatsApp!');
  };

  const handleSendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !activeTenant?.id) return;

    setIsSubmitting(true);
    try {
      const created = await createSupportTicketInSupabase({
        tenantId: activeTenant.id,
        userId: user?.id,
        subject: ticketSubject.trim(),
        description: ticketDesc.trim(),
      });
      setTickets((prev) => [created, ...prev]);
      setTicketSubject('');
      setTicketDesc('');
      onTriggerToast('Chamado salvo no banco de dados com sucesso!');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao registrar chamado no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="material-symbols-outlined text-[#7c3aed] text-2xl">menu_book</span>
            <h1 className="text-xl font-bold text-[#131b2e]">
              Biblioteca de Ajuda, Tour Guiado & Suporte
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-purple-100 text-[#7c3aed]">
              18 Telas Explicadas
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#4a4455] mt-1">
            Entenda cada tela do sistema na ordem certa de preenchimento, retome o tour guiado ou abra um chamado com o suporte da <b>P4D Mídia</b>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tour && (
            <button
              type="button"
              onClick={() => {
                if (tour.isPaused) {
                  tour.resumeTour();
                } else {
                  tour.restartTour();
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs sm:text-sm font-bold transition-all shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[1.125rem]">
                {tour.isPaused ? 'play_arrow' : 'explore'}
              </span>
              {tour.isPaused
                ? `Continuar Tour (Passo ${tour.currentStepIndex + 1}/${tour.totalSteps})`
                : 'Iniciar Tour Guiado'}
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenSupportWhatsApp}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#25d366] text-white text-xs sm:text-sm font-bold hover:bg-[#20bd5a] transition-all shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[1.125rem]">chat</span>
            WhatsApp do Suporte
          </button>
        </div>
      </div>

      {/* Tabs Principais */}
      <div className="flex border-b border-[#e2e8f0] gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('biblioteca')}
          className={`pb-3 font-bold text-sm transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'biblioteca'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">menu_book</span>
          Biblioteca de Telas & Ordem de Preenchimento ({ONBOARDING_GUIDE_STEPS.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('suporte')}
          className={`pb-3 font-bold text-sm transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'suporte'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">support_agent</span>
          Chamados & FAQ ({tickets.length})
        </button>
      </div>

      {/* ======================================================================== */}
      {/* ABA 1: BIBLIOTECA COMPLETA DAS 18 TELAS                                  */}
      {/* ======================================================================== */}
      {activeTab === 'biblioteca' && (
        <div className="space-y-6">
          {/* Painel de Checklist Real da Empresa */}
          <div className="bg-gradient-to-r from-[#1e1b4b] via-[#3b1c7a] to-[#630ed4] rounded-2xl p-5 sm:p-6 text-white shadow-md">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-emerald-300">task_alt</span>
                  <h2 className="text-base sm:text-lg font-extrabold">
                    Checklist de Implantação de {activeTenant?.name || 'sua empresa'}
                  </h2>
                </div>
                <p className="text-xs text-purple-100 max-w-2xl">
                  Acompanhe em tempo real o que já está gravado no banco de dados. Recomendamos concluir primeiro a <strong>Fase 1 (Passos 1 a 6)</strong> para começar a receber agendamentos hoje mesmo.
                </p>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  <p className="text-2xl font-black text-emerald-300">{setupPercent}%</p>
                  <p className="text-[11px] text-purple-200">
                    {completedChecksCount} de {checkableSteps.length} itens verificados
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 w-full h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                style={{ width: `${setupPercent}%` }}
              />
            </div>

            {/* Chips rápidos dos itens verificáveis */}
            <div className="mt-4 flex flex-wrap gap-2">
              {checkableSteps.map((step) => {
                const status = step.checkCompletion?.(safeLiveContext);
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      if (tour) {
                        tour.goToStep(step.id);
                      } else if (onNavigate) {
                        onNavigate(step.screen);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                      status?.done
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-white/10 border-white/20 text-white hover:bg-white/20'
                    }`}
                    title={status?.label}
                  >
                    <span className="material-symbols-outlined text-xs">
                      {status?.done ? 'check_circle' : 'radio_button_unchecked'}
                    </span>
                    <span>
                      {step.order}. {step.shortTitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Barra de Busca e Filtro por Fase */}
          <div className="bg-white p-4 rounded-2xl border border-[#eaedff] shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-2.5 text-[#7b7487] text-[1.125rem]">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar tela ou dúvida (ex: pix, escala, whatsapp, anamnese, cupom, estoque)..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff] text-xs text-[#131b2e] focus:bg-white focus:outline-none focus:border-[#7c3aed]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-1 rounded-xl bg-[#f2f3ff] border border-[#eaedff] flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedPhase('todas')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    selectedPhase === 'todas'
                      ? 'bg-white text-[#7c3aed] shadow-2xs'
                      : 'text-[#4a4455] hover:text-[#131b2e]'
                  }`}
                >
                  Todas (18)
                </button>
                {ONBOARDING_PHASES.map((phase) => (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => setSelectedPhase(phase.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      selectedPhase === phase.id
                        ? 'bg-white text-[#7c3aed] shadow-2xs'
                        : 'text-[#4a4455] hover:text-[#131b2e]'
                    }`}
                  >
                    {phase.id === 'essencial'
                      ? '1. Essenciais'
                      : phase.id === 'operacao'
                      ? '2. Operação'
                      : '3. Crescimento'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="px-2.5 py-1.5 rounded-lg border border-[#eaedff] text-[11px] font-semibold text-[#4a4455] hover:bg-slate-50 cursor-pointer"
                >
                  Expandir todas
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="px-2.5 py-1.5 rounded-lg border border-[#eaedff] text-[11px] font-semibold text-[#4a4455] hover:bg-slate-50 cursor-pointer"
                >
                  Recolher
                </button>
              </div>
            </div>
          </div>

          {/* Lista de Cards das 18 Telas */}
          {filteredSteps.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#eaedff] p-10 text-center space-y-2">
              <span className="material-symbols-outlined text-4xl text-[#7b7487]">search_off</span>
              <p className="font-bold text-sm text-[#131b2e]">Nenhuma tela encontrada para "{searchQuery}"</p>
              <p className="text-xs text-[#7b7487]">
                Tente buscar por palavras simples como "pix", "agenda", "serviço", "whatsapp" ou limpe o filtro.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {ONBOARDING_PHASES.filter(
                (p) => selectedPhase === 'todas' || p.id === selectedPhase
              ).map((phase) => {
                const phaseItems = filteredSteps.filter((s) => s.phase === phase.id);
                if (phaseItems.length === 0) return null;

                return (
                  <div key={phase.id} className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-1">
                      <div>
                        <h3 className="text-sm font-extrabold text-[#131b2e]">{phase.title}</h3>
                        <p className="text-xs text-[#7b7487]">{phase.subtitle}</p>
                      </div>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border w-fit ${phase.badgeColor}`}>
                        {phaseItems.length} tela(s)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                      {phaseItems.map((step) => {
                        const isExpanded = expandedStepIds.includes(step.id);
                        const liveStatus = step.checkCompletion
                          ? step.checkCompletion(safeLiveContext)
                          : null;
                        const isVisited = tour?.completedStepIds.includes(step.id);

                        return (
                          <div
                            key={step.id}
                            className="bg-white rounded-2xl border border-[#eaedff] shadow-2xs overflow-hidden hover:border-[#7c3aed]/40 transition-all"
                          >
                            {/* Header clicável do card */}
                            <div
                              onClick={() => toggleExpandStep(step.id)}
                              className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#fcfdff] transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-xl bg-purple-50 text-[#7c3aed] flex items-center justify-center shrink-0 border border-purple-100 font-extrabold relative">
                                  <span className="material-symbols-outlined text-xl">{step.icon}</span>
                                  <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-[#131b2e] text-white text-[10px] font-black flex items-center justify-center">
                                    {step.order}
                                  </span>
                                </div>

                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h4 className="font-bold text-sm text-[#131b2e]">{step.title}</h4>
                                    {liveStatus && (
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                          liveStatus.done
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`}
                                      >
                                        {liveStatus.done ? `✓ ${liveStatus.label}` : liveStatus.label}
                                      </span>
                                    )}
                                    {!liveStatus && isVisited && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-[#7c3aed] border border-purple-200">
                                        ✓ Visto no Tour
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#7b7487] mt-0.5 line-clamp-1">
                                    {step.summary}
                                  </p>
                                </div>
                              </div>

                              <span className="material-symbols-outlined text-[#7b7487] shrink-0 transition-transform">
                                {isExpanded ? 'expand_less' : 'expand_more'}
                              </span>
                            </div>

                            {/* Conteúdo expandido completo */}
                            {isExpanded && (
                              <div className="px-4 pb-5 pt-2 border-t border-[#eaedff] bg-[#fcfdff] space-y-4 text-xs">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="space-y-2.5">
                                    <div>
                                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7c3aed] mb-1">
                                        Para que serve
                                      </p>
                                      <p className="text-xs text-[#131b2e] leading-relaxed">{step.summary}</p>
                                    </div>

                                    <div className="p-3 rounded-xl bg-white border border-[#eaedff] text-[#4a4455] leading-relaxed">
                                      <strong className="text-[#131b2e]">Por que seguir esta ordem: </strong>
                                      {step.whyOrderMatters}
                                    </div>

                                    <div className="p-3 rounded-xl bg-purple-50 border border-purple-200/70 text-purple-950 flex items-start gap-2">
                                      <span className="material-symbols-outlined text-[#7c3aed] text-base shrink-0">
                                        lightbulb
                                      </span>
                                      <p className="leading-relaxed">
                                        <strong>Dica prática:</strong> {step.proTip}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="bg-white p-4 rounded-xl border border-[#eaedff] space-y-2">
                                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#131b2e]">
                                      Passo a passo · O que preencher nesta tela
                                    </p>
                                    <ol className="space-y-2">
                                      {step.whatToFill.map((line, idx) => (
                                        <li key={idx} className="flex items-start gap-2 leading-relaxed">
                                          <span className="w-5 h-5 rounded-full bg-purple-100 text-[#7c3aed] font-extrabold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                            {idx + 1}
                                          </span>
                                          <span className="text-[#334155]">{line}</span>
                                        </li>
                                      ))}
                                    </ol>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#eaedff]">
                                  {onNavigate && (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate(step.screen)}
                                      className="px-4 py-2 rounded-xl border border-[#eaedff] bg-white hover:bg-slate-50 text-[#131b2e] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-sm text-[#7c3aed]">
                                        open_in_new
                                      </span>
                                      Ir para esta tela
                                    </button>
                                  )}

                                  {tour && (
                                    <button
                                      type="button"
                                      onClick={() => tour.goToStep(step.id)}
                                      className="px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-sm">play_arrow</span>
                                      Iniciar tour a partir daqui
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================================================================== */}
      {/* ABA 2: CHAMADOS INTERNOS & FAQ                                           */}
      {/* ======================================================================== */}
      {activeTab === 'suporte' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* FAQ + Histórico de Chamados - 7 colunas */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-[#131b2e]">
                Meus Chamados Registrados ({tickets.length})
              </h3>
              {tickets.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#f8f9fa] border border-[#eaedff] text-center text-xs text-[#7b7487]">
                  Nenhum chamado aberto até o momento. Use o formulário ao lado para enviar uma solicitação.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {tickets.map((t) => (
                    <div key={t.id} className="p-3.5 rounded-xl bg-[#f8f9fa] border border-[#eaedff] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-xs sm:text-sm text-[#131b2e]">{t.subject}</p>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-[#7c3aed]">
                          {t.status}
                        </span>
                      </div>
                      {t.description && (
                        <p className="text-xs text-[#4a4455] leading-relaxed">{t.description}</p>
                      )}
                      <p className="text-[11px] text-[#7b7487]">Registrado em: {t.createdAt}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-[#131b2e]">Perguntas Frequentes (FAQ)</h3>

              <div className="space-y-3">
                {[
                  {
                    q: 'Como alterar o número do WhatsApp que envia os lembretes?',
                    a: 'Acesse a aba WhatsApp Pro > Conexão QR Code e escaneie o código com o aparelho da clínica.',
                  },
                  {
                    q: 'Como funciona a cobrança de sinal Pix no agendamento online?',
                    a: 'Na aba Agendamento Online ou Gateway & Pix, ative a opção de sinal e defina o valor ou percentual.',
                  },
                  {
                    q: 'Os profissionais têm acesso ao financeiro completo da clínica?',
                    a: 'Não. Cada empresa tem seus dados isolados e as permissões são controladas por perfil de acesso.',
                  },
                  {
                    q: 'O que acontece quando o cliente não comparece (No-Show)?',
                    a: 'Basta marcar o status do agendamento como "Não Compareceu" na Agenda.',
                  },
                ].map((item, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-[#f8f9fa] border border-[#eaedff] space-y-1">
                    <p className="font-bold text-xs sm:text-sm text-[#131b2e]">{item.q}</p>
                    <p className="text-xs text-[#4a4455] leading-relaxed">{item.a}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Formulário de Chamado - 5 colunas */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-4 h-fit">
            <h3 className="text-base font-bold text-[#131b2e]">Abrir Chamado Interno</h3>
            <p className="text-xs text-[#7b7487]">
              Envie sua solicitação diretamente para o banco de suporte da equipe.
            </p>

            <form onSubmit={handleSendTicket} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Assunto / Tópico</label>
                <input
                  type="text"
                  placeholder="Ex: Dúvida na emissão de comissões"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Descrição Detalhada</label>
                <textarea
                  rows={4}
                  placeholder="Explique o que deseja ou informe detalhes do ocorrido..."
                  value={ticketDesc}
                  onChange={(e) => setTicketDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Registrando chamado...' : 'Registrar Solicitação'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
