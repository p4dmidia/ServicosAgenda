-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0017: PROGRESSO DO TOUR GUIADO DE ONBOARDING
-- Persiste no banco real onde cada usuário parou no tour (por empresa + usuário),
-- permitindo pausar para preencher e retomar exatamente do mesmo passo mesmo após F5.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_onboarding_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status VARCHAR(30) DEFAULT 'not_started' NOT NULL
        CHECK (status IN ('not_started', 'in_progress', 'paused', 'completed', 'dismissed')),
    current_step_id VARCHAR(80),
    completed_step_ids JSONB DEFAULT '[]'::jsonb NOT NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT user_onboarding_progress_tenant_user_unique UNIQUE (tenant_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_onboarding_progress_user_tenant
    ON public.user_onboarding_progress (user_id, tenant_id);

ALTER TABLE public.user_onboarding_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_onboarding_progress_self_policy ON public.user_onboarding_progress;
CREATE POLICY user_onboarding_progress_self_policy ON public.user_onboarding_progress
    FOR ALL TO authenticated
    USING (
        user_id = auth.uid()
        AND (
            public.is_super_admin(auth.uid())
            OR public.is_tenant_member(tenant_id, auth.uid())
        )
    )
    WITH CHECK (
        user_id = auth.uid()
        AND (
            public.is_super_admin(auth.uid())
            OR public.is_tenant_member(tenant_id, auth.uid())
        )
    );
