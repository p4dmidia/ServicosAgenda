-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0006: PERMITIR CADASTRO E VÍNCULO DE EMPRESAS POR USUÁRIOS
-- Permite que usuários autenticados criem seus próprios tenants e registros de tenant_members
-- ==============================================================================

-- 1. POLÍTICA DE INSERT NA TABELA TENANTS
-- Permite que qualquer usuário autenticado ou super admin insira uma nova empresa
DROP POLICY IF EXISTS tenants_insert_policy ON public.tenants;
CREATE POLICY tenants_insert_policy ON public.tenants
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR (auth.uid() IS NOT NULL)
    );

-- 2. POLÍTICA DE INSERT NA TABELA TENANT_MEMBERS
-- Permite que um usuário autenticado se associe como membro/proprietário da empresa criada
DROP POLICY IF EXISTS tenant_members_insert_policy ON public.tenant_members;
CREATE POLICY tenant_members_insert_policy ON public.tenant_members
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR (user_id = auth.uid())
    );

-- 3. POLÍTICA DE SELECT NA TABELA TENANTS
-- Garante que um usuário veja apenas os tenants dos quais é membro ou se for super admin
DROP POLICY IF EXISTS tenants_select_policy ON public.tenants;
CREATE POLICY tenants_select_policy ON public.tenants
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(id, auth.uid())
        OR owner_email = (auth.jwt() ->> 'email')
    );
