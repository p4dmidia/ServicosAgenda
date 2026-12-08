import React, { useState, useEffect } from 'react';
import {
  ONBOARDING_PHASES,
  OnboardingLiveContext,
} from '../../data/onboardingGuideData';
import { OnboardingTourController } from '../../hooks/useOnboardingTour';

interface GuidedTourOverlayProps {
  tour: OnboardingTourController;
  liveContext: OnboardingLiveContext;
  companyName?: string;
}

export const GuidedTourOverlay: React.FC<GuidedTourOverlayProps> = ({
  tour,
  liveContext,
  companyName,
}) => {
  const [showIndexDrawer, setShowIndexDrawer] = useState(false);

  // Smoothly scroll highlighted nav item into view in sidebar when step changes
  useEffect(() => {
    if (!tour.isTourOpen || !tour.highlightedScreen) return;
    const navEl = document.getElementById(`nav-item-${tour.highlightedScreen}`);
    if (navEl) {
      navEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [tour.isTourOpen, tour.highlightedScreen]);

  // Reset index drawer when tour closes
  useEffect(() => {
    if (!tour.isTourOpen) setShowIndexDrawer(false);
  }, [tour.isTourOpen]);

  const step = tour.currentStep;
  const progressPercent = Math.round(((tour.currentStepIndex + 1) / tour.totalSteps) * 100);
  const liveStatus = step.checkCompletion ? step.checkCompletion(liveContext) : null;
  const isLastStep = tour.currentStepIndex + 1 >= tour.totalSteps;

  return (
    <>
      {/* 1. MODAL DE BOAS-VINDAS NO PRIMEIRO ACESSO */}
      {tour.showWelcomeModal && (
        <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-[#7c3aed] via-[#630ed4] to-indigo-700 p-6 text-white">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center">
                  <span className="material-symbols-outlined text-2xl">explore</span>
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-purple-200">
                    Guia Interativo · Primeiro Acesso
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold leading-tight">
                    Bem-vindo(a) à {companyName || 'sua nova conta'}!
                  </h2>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-purple-100 leading-relaxed">
                Preparamos um <strong>Tour Guiado passo a passo</strong> pelas {tour.totalSteps} tela{tour.totalSteps === 1 ? '' : 's'} liberada{tour.totalSteps === 1 ? '' : 's'} para o seu perfil — para você nunca ficar em dúvida sobre como usar o sistema.
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs text-[#4a4455]">
              <div className="space-y-2.5">
                {ONBOARDING_PHASES.filter((phase) =>
                  tour.steps.some((s) => s.phase === phase.id)
                ).map((phase) => (
                  <div
                    key={phase.id}
                    className="p-3 rounded-xl bg-[#f8f9ff] border border-[#eaedff] flex items-start gap-2.5"
                  >
                    <span className="material-symbols-outlined text-[#7c3aed] text-base mt-0.5 shrink-0">
                      check_circle
                    </span>
                    <div>
                      <p className="font-bold text-[#131b2e]">{phase.title}</p>
                      <p className="text-[11px] text-[#7b7487] mt-0.5">{phase.subtitle}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2">
                <span className="material-symbols-outlined text-emerald-600 text-base shrink-0">
                  pause_circle
                </span>
                <p className="text-[11px] leading-relaxed">
                  <strong>No seu ritmo:</strong> em qualquer tela você pode clicar em{' '}
                  <strong>"Pausar para preencher"</strong>, cadastrar seus dados com calma e depois clicar em{' '}
                  <strong>"Continuar Tour"</strong> para retomar exatamente de onde parou (salvo na sua conta!).
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  disabled={tour.isSaving}
                  onClick={() => tour.dismissWelcome()}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#eaedff] text-[#4a4455] hover:bg-slate-50 font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Agora não (ver depois)
                </button>
                <button
                  type="button"
                  disabled={tour.isSaving}
                  onClick={() => tour.startTour()}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white font-bold shadow-md shadow-purple-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-base">play_arrow</span>
                  <span>Começar Tour Guiado</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. CARTÃO INTERATIVO DO TOUR ATIVO (NÃO BLOQUEIA A VISUALIZAÇÃO DA TELA!) */}
      {tour.isTourOpen && (
        <div
          id="guided-tour-coach-card"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[430px] z-[65] bg-white rounded-2xl shadow-2xl border-2 border-[#7c3aed]/40 overflow-hidden flex flex-col max-h-[82vh] animate-in slide-in-from-bottom-4 duration-200"
        >
          {/* Header com barra de progresso */}
          <div className="bg-gradient-to-r from-[#1e1b4b] via-[#4c1d95] to-[#7c3aed] px-4 py-3.5 text-white shrink-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-xl">{step.icon}</span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-purple-100">
                      {step.phaseLabel}
                    </span>
                    <span className="text-[11px] font-bold text-purple-200">
                      Passo {tour.currentStepIndex + 1} de {tour.totalSteps}
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold text-white truncate mt-0.5">
                    {step.title}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowIndexDrawer((prev) => !prev)}
                  className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold text-white flex items-center gap-1 transition-colors cursor-pointer"
                  title={`Ver índice das ${tour.totalSteps} telas`}
                >
                  <span className="material-symbols-outlined text-sm">format_list_numbered</span>
                  <span className="hidden sm:inline">{showIndexDrawer ? 'Voltar' : 'Índice'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => tour.closeTourAndSave()}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Sair e salvar ponto atual"
                >
                  <span className="material-symbols-outlined text-base">close</span>
                </button>
              </div>
            </div>

            {/* Barra de progresso visual */}
            <div className="mt-3 w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Corpo rolável: ou Índice de 18 etapas, ou Explicação detalhada da tela */}
          <div className="p-4 overflow-y-auto space-y-3.5 text-xs text-[#4a4455] flex-1">
            {showIndexDrawer ? (
              <div className="space-y-4">
                <p className="text-[11px] text-[#7b7487]">
                  Clique em qualquer etapa abaixo para ir direto para aquela tela e ver a explicação:
                </p>
                {ONBOARDING_PHASES.map((phase) => {
                  const phaseSteps = tour.steps.filter((s) => s.phase === phase.id);
                  if (phaseSteps.length === 0) return null;
                  return (
                    <div key={phase.id} className="space-y-1.5">
                      <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#131b2e]">
                        {phase.title}
                      </h4>
                      <div className="space-y-1">
                        {phaseSteps.map((s) => {
                          const isCurrent = s.id === step.id;
                          const isVisited = tour.completedStepIds.includes(s.id);
                          const check = s.checkCompletion ? s.checkCompletion(liveContext) : null;
                          const displayOrder = tour.steps.findIndex((item) => item.id === s.id) + 1;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                setShowIndexDrawer(false);
                                tour.goToStep(s.id);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                                isCurrent
                                  ? 'bg-purple-50 border-[#7c3aed] text-[#630ed4] font-bold'
                                  : 'bg-white border-[#eaedff] hover:bg-slate-50 text-[#131b2e]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                                    check?.done || isVisited
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : isCurrent
                                      ? 'bg-[#7c3aed] text-white'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {check?.done || isVisited ? '✓' : displayOrder}
                                </span>
                                <span className="truncate text-xs">{s.shortTitle}</span>
                              </div>
                              {check && (
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                    check.done
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {check.done ? 'OK' : 'Pendente'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                {/* Badge de status real no banco de dados */}
                {liveStatus && (
                  <div
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                      liveStatus.done
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-[11px]">
                      <span className="material-symbols-outlined text-base">
                        {liveStatus.done ? 'verified' : 'pending_actions'}
                      </span>
                      <span>{liveStatus.done ? 'Já preenchido no banco' : 'Etapa pendente'}</span>
                    </div>
                    <span className="text-[11px] font-semibold">{liveStatus.label}</span>
                  </div>
                )}

                {/* Para que serve */}
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7c3aed] mb-1">
                    Para que serve esta tela
                  </p>
                  <p className="text-xs text-[#131b2e] leading-relaxed">{step.summary}</p>
                </div>

                {/* Por que nesta ordem */}
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-700 leading-relaxed">
                  <strong className="text-[#131b2e]">Por que agora: </strong>
                  {step.whyOrderMatters}
                </div>

                {/* O que preencher nesta tela */}
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#131b2e] mb-1.5">
                    O que preencher nesta etapa
                  </p>
                  <ol className="space-y-1.5">
                    {step.whatToFill.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="w-5 h-5 rounded-full bg-purple-100 text-[#7c3aed] font-extrabold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span className="text-xs text-[#334155]">{item}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Dica prática */}
                <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200/70 text-[11px] text-purple-950 flex items-start gap-2">
                  <span className="material-symbols-outlined text-[#7c3aed] text-base shrink-0">lightbulb</span>
                  <p className="leading-relaxed">
                    <strong>Dica:</strong> {step.proTip}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Rodapé de ações */}
          <div className="p-3.5 bg-[#f8f9ff] border-t border-[#eaedff] space-y-2.5 shrink-0">
            {/* Botão principal: Pausar para preencher esta tela */}
            <button
              type="button"
              disabled={tour.isSaving}
              onClick={() => tour.pauseToFill()}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-base">edit_note</span>
              <span>Pausar para preencher esta tela agora</span>
            </button>

            {/* Navegação Anterior / Próximo */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={tour.currentStepIndex === 0 || tour.isSaving}
                onClick={() => tour.prevStep()}
                className="px-3.5 py-2 rounded-xl border border-[#eaedff] bg-white hover:bg-slate-50 text-[#131b2e] text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-sm">arrow_back</span>
                Anterior
              </button>

              <span className="text-[10px] text-[#7b7487] font-medium">
                {tour.isSaving ? 'Salvando no banco...' : 'Progresso salvo'}
              </span>

              <button
                type="button"
                disabled={tour.isSaving}
                onClick={() => tour.nextStep()}
                className="px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold flex items-center gap-1 shadow-xs transition-all cursor-pointer disabled:opacity-50"
              >
                <span>{isLastStep ? 'Concluir Tour' : 'Próximo'}</span>
                <span className="material-symbols-outlined text-sm">
                  {isLastStep ? 'check_circle' : 'arrow_forward'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. A pílula de retomada pausada agora é exibida de forma unificada no FloatingHelpWidget */}
    </>
  );
};
