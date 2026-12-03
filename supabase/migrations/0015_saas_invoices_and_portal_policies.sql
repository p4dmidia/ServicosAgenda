-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0015: POLÍTICAS DE FATURAS SAAS, AUDITORIA E PORTAL DO CLIENTE
-- ==============================================================================

-- 1. SAAS_INVOICES: PERMITIR TENANT GERAR FATURA PENDENTE E SUPER ADMIN GERENCIAR TUDO
DROP POLICY IF EXISTS saas_invoices_tenant_insert_policy ON public.saas_invoices;
CREATE POLICY saas_invoices_tenant_insert_policy ON public.saas_invoices
    FOR INSERT TO authenticated
    WITH CHECK (
        status = 'pending'
        AND (
            public.is_tenant_member(tenant_id, auth.uid())
            OR public.is_super_admin(auth.uid())
        )
    );

DROP POLICY IF EXISTS saas_invoices_super_admin_policy ON public.saas_invoices;
CREATE POLICY saas_invoices_super_admin_policy ON public.saas_invoices
    FOR ALL TO authenticated
    USING (public.is_super_admin(auth.uid()))
    WITH CHECK (public.is_super_admin(auth.uid()));

-- 2. AUDIT_LOGS: GARANTIR LEITURA E GRAVAÇÃO PARA SUPER ADMIN E MEMBROS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_super_admin_select_policy ON public.audit_logs;
CREATE POLICY audit_logs_super_admin_select_policy ON public.audit_logs
    FOR SELECT TO authenticated
    USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS audit_logs_authenticated_insert_policy ON public.audit_logs;
CREATE POLICY audit_logs_authenticated_insert_policy ON public.audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR (tenant_id IS NOT NULL AND public.is_tenant_member(tenant_id, auth.uid()))
    );

-- 3. PORTAL DO CLIENTE: LEITURA DE CUPONS ATIVOS, FIDELIDADE E ASSINATURA PRÓPRIA
DROP POLICY IF EXISTS marketing_coupons_client_read_active_policy ON public.marketing_coupons;
CREATE POLICY marketing_coupons_client_read_active_policy ON public.marketing_coupons
    FOR SELECT TO authenticated
    USING (status = 'Ativo');

DROP POLICY IF EXISTS loyalty_accounts_client_self_select_policy ON public.loyalty_accounts;
CREATE POLICY loyalty_accounts_client_self_select_policy ON public.loyalty_accounts
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.clients c
            WHERE c.id = loyalty_accounts.client_id
              AND c.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS client_subscriptions_client_self_select_policy ON public.client_subscriptions;
CREATE POLICY client_subscriptions_client_self_select_policy ON public.client_subscriptions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.clients c
            WHERE c.id = client_subscriptions.client_id
              AND c.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS subscription_plans_client_read_active_policy ON public.subscription_plans;
CREATE POLICY subscription_plans_client_read_active_policy ON public.subscription_plans
    FOR SELECT TO authenticated
    USING (is_active = true);
