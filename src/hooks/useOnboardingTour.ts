import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ScreenType } from '../types';
import {
  ONBOARDING_GUIDE_STEPS,
  OnboardingGuideStep,
  getGuideStepById,
  getGuideStepByScreen,
} from '../data/onboardingGuideData';
import {
  UserOnboardingProgress,
  OnboardingStatus,
  fetchOnboardingProgressFromSupabase,
  saveOnboardingProgressInSupabase,
} from '../services/onboardingService';

interface UseOnboardingTourParams {
  tenantId?: string | null;
  userId?: string | null;
  allowedScreens?: ScreenType[];
  onNavigate: (screen: ScreenType) => void;
  onTriggerToast: (msg: string) => void;
}

export interface OnboardingTourController {
  isLoading: boolean;
  isSaving: boolean;
  progress: UserOnboardingProgress | null;
  steps: OnboardingGuideStep[];
  currentStep: OnboardingGuideStep;
  currentStepIndex: number;
  totalSteps: number;
  showWelcomeModal: boolean;
  isTourOpen: boolean;
  isPaused: boolean;
  completedStepIds: string[];
  highlightedScreen: ScreenType | null;
  startTour: (fromStepId?: string) => Promise<void>;
  nextStep: () => Promise<void>;
  prevStep: () => Promise<void>;
  goToStep: (stepId: string) => Promise<void>;
  pauseToFill: () => Promise<void>;
  resumeTour: () => Promise<void>;
  dismissWelcome: () => Promise<void>;
  closeTourAndSave: () => Promise<void>;
  restartTour: () => Promise<void>;
  explainScreen: (screen: ScreenType) => Promise<void>;
}

export function useOnboardingTour({
  tenantId,
  userId,
  allowedScreens,
  onNavigate,
  onTriggerToast,
}: UseOnboardingTourParams): OnboardingTourController {
  const [progress, setProgress] = useState<UserOnboardingProgress | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(false);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  const allowedScreensKey = allowedScreens ? allowedScreens.join(',') : '__ALL__';

  const availableSteps = useMemo<OnboardingGuideStep[]>(() => {
    if (!allowedScreens) return ONBOARDING_GUIDE_STEPS;
    const filtered = ONBOARDING_GUIDE_STEPS.filter((s) => allowedScreens.includes(s.screen));
    return filtered.length > 0 ? filtered : [ONBOARDING_GUIDE_STEPS[0]];
  }, [allowedScreensKey]);

  const availableStepsRef = useRef(availableSteps);
  availableStepsRef.current = availableSteps;

  // Load real progress from Supabase whenever tenant or user changes
  useEffect(() => {
    if (!tenantId || !userId) {
      setProgress(null);
      setShowWelcomeModal(false);
      setIsTourOpen(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    fetchOnboardingProgressFromSupabase(tenantId, userId)
      .then((loaded) => {
        if (cancelled) return;
        setProgress(loaded);
        if (loaded.status === 'not_started') {
          setShowWelcomeModal(true);
          setIsTourOpen(false);
        } else if (loaded.status === 'in_progress') {
          setShowWelcomeModal(false);
          setIsTourOpen(true);
          const allowed = availableStepsRef.current;
          const loadedStep =
            allowed.find((s) => s.id === loaded.currentStepId) || allowed[0];
          if (loadedStep) {
            onNavigateRef.current(loadedStep.screen);
          }
        } else {
          setShowWelcomeModal(false);
          setIsTourOpen(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Aviso ao carregar progresso do tour guiado:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tenantId, userId]);

  const currentStep = useMemo<OnboardingGuideStep>(() => {
    return (
      availableSteps.find((s) => s.id === progress?.currentStepId) ||
      availableSteps[0]
    );
  }, [availableSteps, progress?.currentStepId]);

  const currentStepIndex = useMemo(() => {
    const idx = availableSteps.findIndex((s) => s.id === currentStep.id);
    return idx >= 0 ? idx : 0;
  }, [availableSteps, currentStep.id]);

  const persistProgress = useCallback(
    async (next: {
      status: OnboardingStatus;
      currentStepId: string;
      completedStepIds: string[];
      completedAt?: string | null;
    }) => {
      if (!tenantId || !userId) return;
      setIsSaving(true);
      try {
        const saved = await saveOnboardingProgressInSupabase(tenantId, userId, {
          status: next.status,
          currentStepId: next.currentStepId,
          completedStepIds: next.completedStepIds,
          startedAt: progress?.startedAt || new Date().toISOString(),
          completedAt: next.completedAt ?? null,
        });
        setProgress(saved);
      } catch (err: any) {
        onTriggerToast(err?.message || 'Erro ao salvar progresso do tour no banco de dados.');
      } finally {
        setIsSaving(false);
      }
    },
    [tenantId, userId, progress?.startedAt, onTriggerToast]
  );

  const startTour = useCallback(
    async (fromStepId?: string) => {
      const target =
        availableSteps.find((s) => s.id === fromStepId) ||
        currentStep ||
        availableSteps[0];
      setShowWelcomeModal(false);
      setIsTourOpen(true);
      onNavigate(target.screen);
      await persistProgress({
        status: 'in_progress',
        currentStepId: target.id,
        completedStepIds: progress?.completedStepIds || [],
      });
    },
    [availableSteps, currentStep, onNavigate, persistProgress, progress?.completedStepIds]
  );

  const goToStep = useCallback(
    async (stepId: string) => {
      const target = availableSteps.find((s) => s.id === stepId);
      if (!target) return;
      setShowWelcomeModal(false);
      setIsTourOpen(true);
      onNavigate(target.screen);
      await persistProgress({
        status: 'in_progress',
        currentStepId: target.id,
        completedStepIds: progress?.completedStepIds || [],
      });
    },
    [availableSteps, onNavigate, persistProgress, progress?.completedStepIds]
  );

  const nextStep = useCallback(async () => {
    const completedSet = new Set(progress?.completedStepIds || []);
    completedSet.add(currentStep.id);
    const updatedCompleted = Array.from(completedSet);

    if (currentStepIndex + 1 >= availableSteps.length) {
      setIsTourOpen(false);
      setShowWelcomeModal(false);
      await persistProgress({
        status: 'completed',
        currentStepId: currentStep.id,
        completedStepIds: updatedCompleted,
        completedAt: new Date().toISOString(),
      });
      onTriggerToast(
        `Tour concluído! Você conheceu todas as ${availableSteps.length} tela(s) liberadas para o seu perfil.`
      );
      return;
    }

    const next = availableSteps[currentStepIndex + 1];
    onNavigate(next.screen);
    await persistProgress({
      status: 'in_progress',
      currentStepId: next.id,
      completedStepIds: updatedCompleted,
    });
  }, [availableSteps, currentStep.id, currentStepIndex, onNavigate, onTriggerToast, persistProgress, progress?.completedStepIds]);

  const prevStep = useCallback(async () => {
    if (currentStepIndex <= 0) return;
    const prev = availableSteps[currentStepIndex - 1];
    onNavigate(prev.screen);
    await persistProgress({
      status: 'in_progress',
      currentStepId: prev.id,
      completedStepIds: progress?.completedStepIds || [],
    });
  }, [availableSteps, currentStepIndex, onNavigate, persistProgress, progress?.completedStepIds]);

  const pauseToFill = useCallback(async () => {
    setIsTourOpen(false);
    setShowWelcomeModal(false);
    await persistProgress({
      status: 'paused',
      currentStepId: currentStep.id,
      completedStepIds: progress?.completedStepIds || [],
    });
    onTriggerToast(
      `Tour pausado no passo ${currentStepIndex + 1}/${availableSteps.length} (${currentStep.shortTitle}). Preencha à vontade e clique em "Continuar Tour" no canto quando terminar!`
    );
  }, [availableSteps.length, currentStep.id, currentStep.shortTitle, currentStepIndex, onTriggerToast, persistProgress, progress?.completedStepIds]);

  const resumeTour = useCallback(async () => {
    const target =
      availableSteps.find((s) => s.id === progress?.currentStepId) || availableSteps[0];
    setShowWelcomeModal(false);
    setIsTourOpen(true);
    onNavigate(target.screen);
    await persistProgress({
      status: 'in_progress',
      currentStepId: target.id,
      completedStepIds: progress?.completedStepIds || [],
    });
  }, [availableSteps, onNavigate, persistProgress, progress?.completedStepIds, progress?.currentStepId]);

  const dismissWelcome = useCallback(async () => {
    setShowWelcomeModal(false);
    setIsTourOpen(false);
    await persistProgress({
      status: 'dismissed',
      currentStepId: availableSteps[0].id,
      completedStepIds: progress?.completedStepIds || [],
    });
    onTriggerToast('Sem problemas! Você pode iniciar o Tour Guiado quando quiser pelo botão de Ajuda.');
  }, [availableSteps, onTriggerToast, persistProgress, progress?.completedStepIds]);

  const closeTourAndSave = useCallback(async () => {
    setIsTourOpen(false);
    setShowWelcomeModal(false);
    await persistProgress({
      status: 'paused',
      currentStepId: currentStep.id,
      completedStepIds: progress?.completedStepIds || [],
    });
    onTriggerToast(
      `Progresso salvo no passo ${currentStepIndex + 1}/${availableSteps.length}. Retome quando quiser pelo botão de Ajuda!`
    );
  }, [availableSteps.length, currentStep.id, currentStepIndex, onTriggerToast, persistProgress, progress?.completedStepIds]);

  const restartTour = useCallback(async () => {
    const first = availableSteps[0];
    setShowWelcomeModal(false);
    setIsTourOpen(true);
    onNavigate(first.screen);
    await persistProgress({
      status: 'in_progress',
      currentStepId: first.id,
      completedStepIds: [],
      completedAt: null,
    });
  }, [availableSteps, onNavigate, persistProgress]);

  const explainScreen = useCallback(
    async (screen: ScreenType) => {
      const match = availableSteps.find((s) => s.screen === screen) || getGuideStepByScreen(screen);
      if (!match || !availableSteps.some((s) => s.id === match.id)) {
        onTriggerToast('Esta tela não faz parte do tour principal. Abra a Biblioteca de Ajuda para consultar suas telas.');
        return;
      }
      await goToStep(match.id);
    },
    [availableSteps, goToStep, onTriggerToast]
  );

  return {
    isLoading,
    isSaving,
    progress,
    steps: availableSteps,
    currentStep,
    currentStepIndex,
    totalSteps: availableSteps.length,
    showWelcomeModal,
    isTourOpen,
    isPaused: progress?.status === 'paused',
    completedStepIds: progress?.completedStepIds || [],
    highlightedScreen: isTourOpen ? currentStep.screen : null,
    startTour,
    nextStep,
    prevStep,
    goToStep,
    pauseToFill,
    resumeTour,
    dismissWelcome,
    closeTourAndSave,
    restartTour,
    explainScreen,
  };
}
