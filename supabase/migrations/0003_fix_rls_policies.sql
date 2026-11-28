-- ==============================================================================
-- CORREÇÃO COMPLETA DAS POLÍTICAS DE ROW LEVEL SECURITY (RLS)
-- Executar no Supabase SQL Editor para corrigir permissões de criação de tenants,
-- membros, perfis, serviços, profissionais, clientes e agendamentos.
-- ==============================================================================

-- 1. TABELA: tenants
-- Permite que usuários autenticados criem novas empresas (onboarding SaaS)
DROP POLICY IF EXISTS tenants_select_policy ON public.tenants;
CREATE POLICY tenants_select_policy ON public.tenants
    FOR SELECT TO public
    USING (
        status = 'ativo'
        OR public.is_super_admin(auth.uid())
        OR public.is_tenant_member(id, auth.uid())
        OR (owner_email IS NOT NULL AND owner_email = auth.jwt()->>'email')
    );

DROP POLICY IF EXISTS tenants_insert_policy ON public.tenants;
CREATE POLICY tenants_insert_policy ON public.tenants
    FOR INSERT TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS tenants_update_policy ON public.tenants;
CREATE POLICY tenants_update_policy ON public.tenants
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR (public.is_tenant_member(id, auth.uid()) AND public.get_user_role_in_tenant(id, auth.uid()) IN ('owner', 'manager'))
        OR (owner_email IS NOT NULL AND owner_email = auth.jwt()->>'email')
    );

-- 2. TABELA: profiles
-- Permite inserção/criação do próprio perfil pelo usuário autenticado
DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
    FOR SELECT TO authenticated
    USING (auth.uid() = id OR public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS profiles_insert_policy ON public.profiles;
CREATE POLICY profiles_insert_policy ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
CREATE POLICY profiles_update_policy ON public.profiles
    FOR UPDATE TO authenticated
    USING (auth.uid() = id);

-- 3. TABELA: tenant_members
-- Permite que o criador da empresa vincule-se como 'owner' ou que owners adicionem membros
DROP POLICY IF EXISTS tenant_members_select_policy ON public.tenant_members;
CREATE POLICY tenant_members_select_policy ON public.tenant_members
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR auth.uid() = user_id
    );

DROP POLICY IF EXISTS tenant_members_modify_policy ON public.tenant_members;
DROP POLICY IF EXISTS tenant_members_insert_policy ON public.tenant_members;
DROP POLICY IF EXISTS tenant_members_update_policy ON public.tenant_members;
DROP POLICY IF EXISTS tenant_members_delete_policy ON public.tenant_members;

CREATE POLICY tenant_members_insert_policy ON public.tenant_members
    FOR INSERT TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        OR public.is_super_admin(auth.uid())
        OR (public.is_tenant_member(tenant_id, auth.uid()) AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner')
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = tenant_members.tenant_id AND (owner_email = auth.jwt()->>'email'))
    );

CREATE POLICY tenant_members_update_policy ON public.tenant_members
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR (public.is_tenant_member(tenant_id, auth.uid()) AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner')
    );

CREATE POLICY tenant_members_delete_policy ON public.tenant_members
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR (public.is_tenant_member(tenant_id, auth.uid()) AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner')
    );

-- 4. TABELA: services
-- Permite visualização pública de serviços ativos e edição por donos/gerentes do tenant
DROP POLICY IF EXISTS services_select_policy ON public.services;
CREATE POLICY services_select_policy ON public.services
    FOR SELECT TO public
    USING (
        (is_active = true)
        OR public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = services.tenant_id AND owner_email = auth.jwt()->>'email')
    );

DROP POLICY IF EXISTS services_modify_policy ON public.services;
DROP POLICY IF EXISTS services_insert_policy ON public.services;
DROP POLICY IF EXISTS services_update_policy ON public.services;
DROP POLICY IF EXISTS services_delete_policy ON public.services;

CREATE POLICY services_insert_policy ON public.services
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = services.tenant_id AND (owner_email = auth.jwt()->>'email' OR id = auth.uid()))
        -- Permite inserção em ambiente de desenvolvimento nos tenants padrão
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

CREATE POLICY services_update_policy ON public.services
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = services.tenant_id AND (owner_email = auth.jwt()->>'email' OR id = auth.uid()))
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

CREATE POLICY services_delete_policy ON public.services
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = services.tenant_id AND (owner_email = auth.jwt()->>'email' OR id = auth.uid()))
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

-- 5. TABELA: professionals
DROP POLICY IF EXISTS professionals_select_policy ON public.professionals;
CREATE POLICY professionals_select_policy ON public.professionals
    FOR SELECT TO public
    USING (
        (is_active = true)
        OR public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = professionals.tenant_id AND owner_email = auth.jwt()->>'email')
    );

DROP POLICY IF EXISTS professionals_modify_policy ON public.professionals;
DROP POLICY IF EXISTS professionals_insert_policy ON public.professionals;
DROP POLICY IF EXISTS professionals_update_policy ON public.professionals;
DROP POLICY IF EXISTS professionals_delete_policy ON public.professionals;

CREATE POLICY professionals_insert_policy ON public.professionals
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = professionals.tenant_id AND (owner_email = auth.jwt()->>'email' OR id = auth.uid()))
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

CREATE POLICY professionals_update_policy ON public.professionals
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = professionals.tenant_id AND (owner_email = auth.jwt()->>'email' OR id = auth.uid()))
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

CREATE POLICY professionals_delete_policy ON public.professionals
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = professionals.tenant_id AND (owner_email = auth.jwt()->>'email' OR id = auth.uid()))
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

-- 6. TABELA: financial_transactions, stock_products, stock_movements
DROP POLICY IF EXISTS financial_transactions_policy ON public.financial_transactions;
CREATE POLICY financial_transactions_policy ON public.financial_transactions
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = financial_transactions.tenant_id AND owner_email = auth.jwt()->>'email')
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

DROP POLICY IF EXISTS stock_products_policy ON public.stock_products;
CREATE POLICY stock_products_policy ON public.stock_products
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = stock_products.tenant_id AND owner_email = auth.jwt()->>'email')
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );

DROP POLICY IF EXISTS stock_movements_policy ON public.stock_movements;
CREATE POLICY stock_movements_policy ON public.stock_movements
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR EXISTS (SELECT 1 FROM public.tenants WHERE id = stock_movements.tenant_id AND owner_email = auth.jwt()->>'email')
        OR tenant_id IN ('11111111-1111-1111-1111-111111111111'::uuid, '22222222-2222-2222-2222-222222222222'::uuid)
    );
