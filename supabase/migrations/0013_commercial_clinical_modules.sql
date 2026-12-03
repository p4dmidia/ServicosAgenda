-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0013: MÓDULOS COMERCIAIS E CLÍNICOS NO BANCO REAL
-- Cria tabelas reais para Formulários/Anamnese, Marketing, Afiliados e Suporte.
-- ==============================================================================

-- 1. FORMULÁRIOS PERSONALIZADOS / ANAMNESE
CREATE TABLE IF NOT EXISTS public.custom_forms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(60) DEFAULT 'personalizado' NOT NULL,
    linked_service_ids JSONB DEFAULT '[]'::jsonb NOT NULL,
    is_required BOOLEAN DEFAULT true NOT NULL,
    has_product_data_section BOOLEAN DEFAULT false NOT NULL,
    active BOOLEAN DEFAULT true NOT NULL,
    sections JSONB DEFAULT '[]'::jsonb NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_forms_tenant_id ON public.custom_forms (tenant_id);
ALTER TABLE public.custom_forms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS custom_forms_select_policy ON public.custom_forms;
CREATE POLICY custom_forms_select_policy ON public.custom_forms
    FOR SELECT TO public
    USING (
        active = true
        OR public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS custom_forms_modify_policy ON public.custom_forms;
CREATE POLICY custom_forms_modify_policy ON public.custom_forms
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 2. RESPOSTAS DE FORMULÁRIOS / PRONTUÁRIO
CREATE TABLE IF NOT EXISTS public.form_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    form_id UUID REFERENCES public.custom_forms(id) ON DELETE SET NULL,
    form_title VARCHAR(255) NOT NULL,
    client_id VARCHAR(100),
    client_name VARCHAR(255) NOT NULL,
    client_phone VARCHAR(50),
    client_email VARCHAR(255),
    service_id VARCHAR(100),
    service_name VARCHAR(255),
    professional_name VARCHAR(255),
    appointment_id VARCHAR(100),
    answers JSONB DEFAULT '{}'::jsonb NOT NULL,
    product_data JSONB,
    signature_accepted BOOLEAN DEFAULT false NOT NULL,
    status VARCHAR(30) DEFAULT 'completo' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_form_submissions_tenant_id ON public.form_submissions (tenant_id);
CREATE INDEX IF NOT EXISTS idx_form_submissions_created_at ON public.form_submissions (created_at DESC);
ALTER TABLE public.form_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS form_submissions_tenant_policy ON public.form_submissions;
CREATE POLICY form_submissions_tenant_policy ON public.form_submissions
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS form_submissions_public_insert_policy ON public.form_submissions;
CREATE POLICY form_submissions_public_insert_policy ON public.form_submissions
    FOR INSERT TO anon, authenticated
    WITH CHECK (
        tenant_id IS NOT NULL
        AND client_name IS NOT NULL AND length(trim(client_name)) >= 2
    );

-- 3. CAMPANHAS DE MARKETING
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    target_segment VARCHAR(255) NOT NULL,
    target_count INT DEFAULT 0 NOT NULL,
    channel VARCHAR(30) DEFAULT 'WhatsApp' NOT NULL,
    status VARCHAR(30) DEFAULT 'Ativa' NOT NULL,
    messages_sent INT DEFAULT 0 NOT NULL,
    conversions INT DEFAULT 0 NOT NULL,
    revenue_generated NUMERIC(10,2) DEFAULT 0.00 NOT NULL,
    template_message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_tenant_id ON public.marketing_campaigns (tenant_id);
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS marketing_campaigns_tenant_policy ON public.marketing_campaigns;
CREATE POLICY marketing_campaigns_tenant_policy ON public.marketing_campaigns
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 4. CUPONS DE DESCONTO
CREATE TABLE IF NOT EXISTS public.marketing_coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    code VARCHAR(50) NOT NULL,
    type VARCHAR(20) DEFAULT 'percentual' NOT NULL,
    value NUMERIC(10,2) NOT NULL,
    used_count INT DEFAULT 0 NOT NULL,
    max_uses INT DEFAULT 100 NOT NULL,
    valid_until VARCHAR(30) DEFAULT '31/12/2026' NOT NULL,
    status VARCHAR(20) DEFAULT 'Ativo' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT marketing_coupons_tenant_code_unique UNIQUE (tenant_id, code)
);

CREATE INDEX IF NOT EXISTS idx_marketing_coupons_tenant_id ON public.marketing_coupons (tenant_id);
ALTER TABLE public.marketing_coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS marketing_coupons_tenant_policy ON public.marketing_coupons;
CREATE POLICY marketing_coupons_tenant_policy ON public.marketing_coupons
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 5. PARCEIROS & AFILIADOS
CREATE TABLE IF NOT EXISTS public.affiliates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    referral_code VARCHAR(50) NOT NULL,
    referral_link TEXT NOT NULL,
    commission_percent NUMERIC(5,2) DEFAULT 20.00 NOT NULL,
    total_leads INT DEFAULT 0 NOT NULL,
    total_conversions INT DEFAULT 0 NOT NULL,
    total_commission_earned NUMERIC(10,2) DEFAULT 0.00 NOT NULL,
    total_commission_paid NUMERIC(10,2) DEFAULT 0.00 NOT NULL,
    pending_balance NUMERIC(10,2) DEFAULT 0.00 NOT NULL,
    status VARCHAR(30) DEFAULT 'Ativo' NOT NULL,
    pix_key VARCHAR(255),
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_affiliates_tenant_id ON public.affiliates (tenant_id);
ALTER TABLE public.affiliates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS affiliates_tenant_policy ON public.affiliates;
CREATE POLICY affiliates_tenant_policy ON public.affiliates
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 6. LEADS INDICADOS POR AFILIADOS
CREATE TABLE IF NOT EXISTS public.affiliate_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    affiliate_id UUID REFERENCES public.affiliates(id) ON DELETE SET NULL,
    affiliate_name VARCHAR(255) NOT NULL,
    clinic_name VARCHAR(255) NOT NULL,
    owner_name VARCHAR(255) NOT NULL,
    plan_name VARCHAR(100) NOT NULL,
    monthly_value NUMERIC(10,2) DEFAULT 0.00 NOT NULL,
    commission_value NUMERIC(10,2) DEFAULT 0.00 NOT NULL,
    status VARCHAR(50) DEFAULT 'Em Teste' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_affiliate_leads_tenant_id ON public.affiliate_leads (tenant_id);
ALTER TABLE public.affiliate_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS affiliate_leads_tenant_policy ON public.affiliate_leads;
CREATE POLICY affiliate_leads_tenant_policy ON public.affiliate_leads
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 7. CHAMADOS DE SUPORTE INTERNO
CREATE TABLE IF NOT EXISTS public.support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    subject VARCHAR(255) NOT NULL,
    description TEXT,
    status VARCHAR(30) DEFAULT 'Aberto' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant_id ON public.support_tickets (tenant_id);
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_tickets_tenant_policy ON public.support_tickets;
CREATE POLICY support_tickets_tenant_policy ON public.support_tickets
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );
