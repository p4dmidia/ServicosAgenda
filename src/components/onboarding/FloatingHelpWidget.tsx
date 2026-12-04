import React, { useState, useRef, useEffect } from 'react';
import { ScreenType } from '../../types';
import {
  ONBOARDING_GUIDE_STEPS,
  OnboardingLiveContext,
  getGuideStepByScreen,
} from '../../data/onboardingGuideData';
import { OnboardingTourController } from '../../hooks/useOnboardingTour';

interface FloatingHelpWidgetProps {
  currentScreen: ScreenType;
  tour: OnboardingTourController;
  liveContext: OnboardingLiveContext;
  onOpenHelpLibrary: () => void;
}

export const FloatingHelpWidget: React.FC<FloatingHelpWidgetProps> = ({
  currentScreen,
  tour,
  liveContext,
  onOpenHelpLibrary,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close popover on click outside or Escape
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  // Hide while tour coach card or welcome modal is open to avoid visual clutter
  if (tour.isTourOpen || tour.showWelcomeModal) {
    return null;
  }

  const currentScreenGuide = getGuideStepByScreen(currentScreen);
  const checkableSteps = ONBOARDING_GUIDE_STEPS.filter((s) => Boolean(s.checkCompletion));
  const doneCheckableCount = checkableSteps.filter((s) => s.checkCompletion?.(liveContext).done).length;
  const completedStepsCount = tour.completedStepIds.length;
  const isCompleted = tour.progress?.status === 'completed';

  return (
    <div
      ref={containerRef}
      id="floating-help-widget"
      className="fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-2.5"
    >
      {/* Popover Menu de Ajuda */}
      {isMenuOpen && (
        <div className="w-80 max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-150">
          {/* Cabeçalho */}
          <div className="bg-gradient-to-r from-[#1e1b4b] to-[#630ed4] p-4 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-lg text-emerald-300">support_agent</span>
                <h4 className="text-sm font-extrabold">Central de Ajuda & Tour</h4>
              </div>
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="p-1 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
            <p className="text-[11px] text-purple-100 mt-1">
              Configuração da empresa: <strong>{doneCheckableCount} de {checkableSteps.length}</strong> itens essenciais prontos.
            </p>
            <div className="mt-2 w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                style={{
                  width: `${checkableSteps.length > 0 ? Math.round((doneCheckableCount / checkableSteps.length) * 100) : 0}%`,
                }}
              />
            </div>
          </div>

          {/* Ações */}
          <div className="p-2.5 space-y-1.5 text-xs">
            {/* 1. Continuar / Iniciar / Refazer Tour Guiado */}
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                if (tour.isPaused) {
                  tour.resumeTour();
                } else if (isCompleted) {
                  tour.restartTour();
                } else {
                  tour.startTour();
                }
              }}
              className="w-full p-3 rounded-xl bg-purple-50 hover:bg-purple-100/80 border border-purple-200/80 text-left flex items-start gap-3 transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[#7c3aed] text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-lg">
                  {tour.isPaused ? 'play_arrow' : isCompleted ? 'replay' : 'explore'}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold text-[#131b2e]">
                  {tour.isPaused
                    ? `Continuar Tour (Passo ${tour.currentStepIndex + 1}/${tour.totalSteps})`
                    : isCompleted
                    ? 'Refazer Tour Guiado Completo'
                    : 'Iniciar Tour Guiado (18 telas)'}
                </p>
                <p className="text-[11px] text-[#4a4455] mt-0.5 leading-snug">
                  {tour.isPaused
                    ? `Retoma exatamente em "${tour.currentStep.shortTitle}" onde você parou.`
                    : `Passo a passo pela ordem certa (${completedStepsCount}/${tour.totalSteps} vistos).`}
                </p>
              </div>
            </button>

            {/* 2. Explicar esta tela agora */}
            {currentScreenGuide && (
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  tour.explainScreen(currentScreen);
                }}
                className="w-full p-3 rounded-xl bg-white hover:bg-slate-50 border border-[#eaedff] text-left flex items-start gap-3 transition-colors cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">{currentScreenGuide.icon}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[#131b2e]">
                    Explicar esta tela: {currentScreenGuide.shortTitle}
                  </p>
                  <p className="text-[11px] text-[#7b7487] mt-0.5 leading-snug">
                    Mostra para que serve e o que preencher nesta tela agora.
                  </p>
                </div>
              </button>
            )}

            {/* 3. Biblioteca de Ajuda Completa */}
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                onOpenHelpLibrary();
              }}
              className="w-full p-3 rounded-xl bg-white hover:bg-slate-50 border border-[#eaedff] text-left flex items-start gap-3 transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-lg">menu_book</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[#131b2e]">Biblioteca de Ajuda Completa</p>
                <p className="text-[11px] text-[#7b7487] mt-0.5 leading-snug">
                  Todas as 18 telas explicadas, busca rápida, FAQ e chamados.
                </p>
              </div>
            </button>

            {/* Atalho discreto para reiniciar do passo 1 se estiver pausado */}
            {tour.isPaused && (
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  tour.restartTour();
                }}
                className="w-full py-2 text-center text-[11px] font-semibold text-[#7b7487] hover:text-[#7c3aed] transition-colors cursor-pointer"
              >
                Ou reiniciar o tour desde o Passo 1
              </button>
            )}
          </div>
        </div>
      )}

      {/* Barra flutuante no canto inferior direito */}
      <div className="flex items-center gap-2">
        {/* Pílula de retomada rápida quando o tour está pausado */}
        {tour.isPaused && (
          <div
            id="guided-tour-resume-pill"
            className="flex items-center gap-2 bg-[#1e1b4b] text-white pl-3.5 pr-2 py-2 rounded-full shadow-xl border border-purple-400/40"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <div className="text-left leading-tight mr-1 hidden sm:block">
              <p className="text-[11px] font-extrabold text-white">
                Tour pausado · {tour.currentStepIndex + 1}/{tour.totalSteps}
              </p>
              <p className="text-[10px] text-purple-200 truncate max-w-[140px]">
                {tour.currentStep.shortTitle}
              </p>
            </div>
            <button
              type="button"
              disabled={tour.isSaving}
              onClick={() => tour.resumeTour()}
              className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold flex items-center gap-1 transition-colors cursor-pointer shadow-sm"
            >
              <span className="material-symbols-outlined text-sm">play_arrow</span>
              <span>Continuar Tour</span>
            </button>
          </div>
        )}

        {/* Botão Flutuante de Ajuda */}
        <button
          id="floating-help-button"
          type="button"
          onClick={() => setIsMenuOpen((prev) => !prev)}
          className="relative flex items-center gap-2 px-4 py-3 rounded-full bg-[#7c3aed] hover:bg-[#630ed4] text-white font-bold text-xs shadow-xl shadow-purple-700/30 border border-white/20 transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
          title="Central de Ajuda, Tour Guiado e Biblioteca"
        >
          <span className="material-symbols-outlined text-lg">
            {isMenuOpen ? 'close' : 'help'}
          </span>
          <span>Ajuda</span>
          {doneCheckableCount < checkableSteps.length && !isMenuOpen && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 absolute top-2 right-2 animate-pulse" />
          )}
        </button>
      </div>
    </div>
  );
};
