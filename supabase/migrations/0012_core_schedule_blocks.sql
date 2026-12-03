-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0012: BLOQUEIOS DE HORÁRIO NA AGENDA (SCHEDULE_BLOCKS)
-- Persiste bloqueios de intervalo, almoço e indisponibilidades no banco real.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.schedule_blocks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    professional_id UUID REFERENCES public.professionals(id) ON DELETE SET NULL,
    professional_name VARCHAR(255) NOT NULL,
    block_date DATE NOT NULL,
    start_time VARCHAR(10) NOT NULL,
    duration_minutes INT DEFAULT 30 NOT NULL,
    reason TEXT DEFAULT 'Intervalo / Bloqueio' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

COMMENT ON TABLE public.schedule_blocks IS 'Bloqueios de horário (almoço, folgas, compromissos) na grade da agenda do tenant.';

CREATE INDEX IF NOT EXISTS idx_schedule_blocks_tenant_id ON public.schedule_blocks (tenant_id);
CREATE INDEX IF NOT EXISTS idx_schedule_blocks_tenant_date ON public.schedule_blocks (tenant_id, block_date);

ALTER TABLE public.schedule_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schedule_blocks_tenant_policy ON public.schedule_blocks;
CREATE POLICY schedule_blocks_tenant_policy ON public.schedule_blocks
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );
