import { supabase } from '../lib/supabase';
import { ONBOARDING_GUIDE_STEPS } from '../data/onboardingGuideData';

export type OnboardingStatus = 'not_started' | 'in_progress' | 'paused' | 'completed' | 'dismissed';

export interface UserOnboardingProgress {
  tenantId: string;
  userId: string;
  status: OnboardingStatus;
  currentStepId: string;
  completedStepIds: string[];
  startedAt?: string | null;
  completedAt?: string | null;
  updatedAt?: string | null;
  persisted: boolean;
}

const DEFAULT_FIRST_STEP_ID = ONBOARDING_GUIDE_STEPS[0]?.id || 'step-visao-geral';

function mapRowToProgress(row: any, tenantId: string, userId: string): UserOnboardingProgress {
  const validIds = new Set(ONBOARDING_GUIDE_STEPS.map((s) => s.id));
  const currentStepId =
    row.current_step_id && validIds.has(row.current_step_id)
      ? row.current_step_id
      : DEFAULT_FIRST_STEP_ID;

  const completedStepIds = Array.isArray(row.completed_step_ids)
    ? row.completed_step_ids.filter((id: any) => typeof id === 'string' && validIds.has(id))
    : [];

  return {
    tenantId,
    userId,
    status: (row.status || 'not_started') as OnboardingStatus,
    currentStepId,
    completedStepIds,
    startedAt: row.started_at || null,
    completedAt: row.completed_at || null,
    updatedAt: row.updated_at || null,
    persisted: true,
  };
}

export async function fetchOnboardingProgressFromSupabase(
  tenantId: string,
  userId: string
): Promise<UserOnboardingProgress> {
  const fallback: UserOnboardingProgress = {
    tenantId,
    userId,
    status: 'not_started',
    currentStepId: DEFAULT_FIRST_STEP_ID,
    completedStepIds: [],
    startedAt: null,
    completedAt: null,
    updatedAt: null,
    persisted: false,
  };

  if (!tenantId || !userId) return fallback;

  const { data, error } = await supabase
    .from('user_onboarding_progress')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('Erro ao buscar progresso do tour no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar progresso do tour guiado.');
  }

  if (!data) {
    return fallback;
  }

  return mapRowToProgress(data, tenantId, userId);
}

export async function saveOnboardingProgressInSupabase(
  tenantId: string,
  userId: string,
  payload: {
    status: OnboardingStatus;
    currentStepId: string;
    completedStepIds: string[];
    startedAt?: string | null;
    completedAt?: string | null;
  }
): Promise<UserOnboardingProgress> {
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('user_onboarding_progress')
    .upsert(
      {
        tenant_id: tenantId,
        user_id: userId,
        status: payload.status,
        current_step_id: payload.currentStepId,
        completed_step_ids: payload.completedStepIds as any,
        started_at: payload.startedAt || (payload.status !== 'not_started' ? nowIso : null),
        completed_at: payload.status === 'completed' ? payload.completedAt || nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id,user_id' }
    )
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao salvar progresso do tour no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar seu progresso do tour no banco de dados.');
  }

  return mapRowToProgress(data, tenantId, userId);
}
