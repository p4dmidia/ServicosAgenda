-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0014: CHATBOT WHATSAPP, WHATSAPP PRO E PAGAMENTOS
-- Cria tabelas reais para fluxos de chatbot, gatilhos/logs do WhatsApp
-- e complementa booking_payments com tipo de cobrança.
-- ==============================================================================

-- 1. FLUXO DO CHATBOT WHATSAPP (1 por tenant)
CREATE TABLE IF NOT EXISTS public.chatbot_flows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
    enabled BOOLEAN DEFAULT true NOT NULL,
    bot_name VARCHAR(120) DEFAULT 'Assistente Virtual' NOT NULL,
    fallback_message TEXT,
    human_handoff_phone VARCHAR(50),
    nodes JSONB DEFAULT '[]'::jsonb NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chatbot_flows_tenant_id ON public.chatbot_flows (tenant_id);
ALTER TABLE public.chatbot_flows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chatbot_flows_tenant_policy ON public.chatbot_flows;
CREATE POLICY chatbot_flows_tenant_policy ON public.chatbot_flows
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 2. RÉGUA DE GATILHOS AUTOMÁTICOS DO WHATSAPP PRO
CREATE TABLE IF NOT EXISTS public.whatsapp_triggers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    trigger_key VARCHAR(60) NOT NULL,
    title VARCHAR(255) NOT NULL,
    category VARCHAR(40) NOT NULL,
    timing VARCHAR(120) NOT NULL,
    description TEXT,
    enabled BOOLEAN DEFAULT true NOT NULL,
    template TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    CONSTRAINT whatsapp_triggers_tenant_key_unique UNIQUE (tenant_id, trigger_key)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_triggers_tenant_id ON public.whatsapp_triggers (tenant_id);
ALTER TABLE public.whatsapp_triggers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_triggers_tenant_policy ON public.whatsapp_triggers;
CREATE POLICY whatsapp_triggers_tenant_policy ON public.whatsapp_triggers
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 3. HISTÓRICO REAL DE DISPAROS WHATSAPP
CREATE TABLE IF NOT EXISTS public.whatsapp_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    client_name VARCHAR(255) NOT NULL,
    client_phone VARCHAR(50) NOT NULL,
    trigger_title VARCHAR(255) NOT NULL,
    message_preview TEXT,
    status VARCHAR(30) DEFAULT 'enviado' NOT NULL,
    provider_message_id VARCHAR(255),
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_tenant_id ON public.whatsapp_logs (tenant_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_created_at ON public.whatsapp_logs (created_at DESC);
ALTER TABLE public.whatsapp_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS whatsapp_logs_tenant_policy ON public.whatsapp_logs;
CREATE POLICY whatsapp_logs_tenant_policy ON public.whatsapp_logs
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

-- 4. COMPLEMENTAR booking_payments COM TIPO DE COBRANÇA (SINAL / BALCÃO / ASSINATURA)
ALTER TABLE public.booking_payments
ADD COLUMN IF NOT EXISTS charge_type VARCHAR(60) DEFAULT 'Sinal de Reserva';
