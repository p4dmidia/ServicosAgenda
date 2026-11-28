-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0010: SAAS SUBSCRIPTIONS (7-DAY TRIAL) & BOOKING DEPOSIT
-- ==============================================================================

-- 1. ADICIONAR CAMPOS DE PLANO E TRIAL DE 7 DIAS NA TABELA DE TENANTS
ALTER TABLE public.tenants
ADD COLUMN IF NOT EXISTS subscription_status TEXT DEFAULT 'trial' CHECK (subscription_status IN ('trial', 'active', 'past_due', 'canceled', 'suspended')),
ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days'),
ADD COLUMN IF NOT EXISTS current_plan TEXT DEFAULT 'pro' CHECK (current_plan IN ('starter', 'pro', 'enterprise')),
ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS max_professionals INTEGER DEFAULT 10,
ADD COLUMN IF NOT EXISTS max_appointments_month INTEGER DEFAULT 500;

-- 2. GARANTIR TRIAL DE 7 DIAS PARA TENANTS QUE AINDA NÃO POSSUEM DATA
UPDATE public.tenants
SET trial_ends_at = NOW() + INTERVAL '7 days',
    subscription_status = COALESCE(subscription_status, 'trial'),
    current_plan = COALESCE(current_plan, 'pro')
WHERE trial_ends_at IS NULL;

-- 3. TABELA DE ASSINATURAS E HISTÓRICO DE FATURAS DO SAAS
CREATE TABLE IF NOT EXISTS public.saas_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL,
    plan_name TEXT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'refunded', 'canceled')),
    gateway TEXT DEFAULT 'mercadopago',
    payment_method TEXT DEFAULT 'pix',
    external_reference TEXT,
    pix_qr_code TEXT,
    pix_copy_paste TEXT,
    paid_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Habilitar RLS em saas_invoices
ALTER TABLE public.saas_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenants podem visualizar suas proprias faturas saas" ON public.saas_invoices;
CREATE POLICY "Tenants podem visualizar suas proprias faturas saas"
ON public.saas_invoices
FOR SELECT
TO authenticated
USING (
    public.is_tenant_member(tenant_id) OR public.is_super_admin()
);

-- 4. TABELA DE TRANSAÇÕES DE SINAL / PAGAMENTOS DE AGENDAMENTOS
CREATE TABLE IF NOT EXISTS public.booking_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    client_phone TEXT,
    service_name TEXT NOT NULL,
    total_service_price NUMERIC(10, 2) NOT NULL,
    deposit_amount NUMERIC(10, 2) NOT NULL,
    deposit_percentage NUMERIC(5, 2),
    remaining_amount NUMERIC(10, 2) NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'pendente' CHECK (payment_status IN ('pendente', 'pago', 'expirado', 'estornado', 'isento')),
    payment_gateway TEXT DEFAULT 'pix_manual',
    pix_qr_code TEXT,
    pix_copy_paste TEXT,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Habilitar RLS em booking_payments
ALTER TABLE public.booking_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tenants gerenciam pagamentos de seus agendamentos" ON public.booking_payments;
CREATE POLICY "Tenants gerenciam pagamentos de seus agendamentos"
ON public.booking_payments
FOR ALL
TO authenticated
USING (
    public.is_tenant_member(tenant_id) OR public.is_super_admin()
)
WITH CHECK (
    public.is_tenant_member(tenant_id) OR public.is_super_admin()
);

DROP POLICY IF EXISTS "Publico pode criar registros de pagamento de agendamento" ON public.booking_payments;
CREATE POLICY "Publico pode criar registros de pagamento de agendamento"
ON public.booking_payments
FOR INSERT
TO anon, authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Publico pode consultar seu proprio pagamento de agendamento" ON public.booking_payments;
CREATE POLICY "Publico pode consultar seu proprio pagamento de agendamento"
ON public.booking_payments
FOR SELECT
TO anon, authenticated
USING (true);

-- 5. TRIGGER DE TRIAL AUTOMÁTICO NA CRIAÇÃO DE NOVOS TENANTS
CREATE OR REPLACE FUNCTION public.set_new_tenant_saas_trial()
RETURNS TRIGGER AS $$
BEGIN
    NEW.subscription_status := COALESCE(NEW.subscription_status, 'trial');
    NEW.trial_ends_at := COALESCE(NEW.trial_ends_at, NOW() + INTERVAL '7 days');
    NEW.current_plan := COALESCE(NEW.current_plan, 'pro');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_set_tenant_trial ON public.tenants;
CREATE TRIGGER trg_set_tenant_trial
BEFORE INSERT ON public.tenants
FOR EACH ROW
EXECUTE FUNCTION public.set_new_tenant_saas_trial();
