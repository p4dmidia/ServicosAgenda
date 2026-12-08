-- ==============================================================================
-- MIGRATION 0019: Usuários Funcionários (Acesso Limitado) & Gestão Global
-- 1. Adiciona colunas permissions, professional_id, is_active, display_name, email, updated_at em public.tenant_members
-- 2. Retrocompatível: todos os vínculos existentes permanecem is_active = true e role intacto ('owner')
-- 3. Atualiza is_tenant_member() e get_user_role_in_tenant() para respeitar is_active = true
-- 4. Reforça policies RLS em public.tenant_members
-- ==============================================================================

ALTER TABLE public.tenant_members
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS professional_id UUID REFERENCES public.professionals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill seguro de email e nome para vínculos já existentes
UPDATE public.tenant_members tm
SET
  email = COALESCE(tm.email, u.email),
  display_name = COALESCE(
    tm.display_name,
    p.full_name,
    u.raw_user_meta_data->>'full_name',
    split_part(COALESCE(u.email, ''), '@', 1)
  )
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE tm.user_id = u.id
  AND (tm.email IS NULL OR tm.display_name IS NULL);

CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant_active
  ON public.tenant_members (tenant_id, is_active);

CREATE INDEX IF NOT EXISTS idx_tenant_members_user_active
  ON public.tenant_members (user_id, is_active);

-- Atualiza helper is_tenant_member mantendo assinatura original (target_tenant_id, check_user_id)
CREATE OR REPLACE FUNCTION public.is_tenant_member(target_tenant_id UUID, check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_members
    WHERE tenant_id = target_tenant_id
      AND user_id = check_user_id
      AND COALESCE(is_active, true) = true
  );
$$;

-- Atualiza helper get_user_role_in_tenant mantendo assinatura original (target_tenant_id, check_user_id, RETURNS VARCHAR)
CREATE OR REPLACE FUNCTION public.get_user_role_in_tenant(target_tenant_id UUID, check_user_id UUID DEFAULT auth.uid())
RETURNS VARCHAR
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.tenant_members
  WHERE tenant_id = target_tenant_id
    AND user_id = check_user_id
    AND COALESCE(is_active, true) = true
  LIMIT 1;
$$;

-- Policies RLS de tenant_members (Super Admin gerencia tudo; Owner gerencia apenas sua empresa)
DROP POLICY IF EXISTS tenant_members_select_policy ON public.tenant_members;
CREATE POLICY tenant_members_select_policy ON public.tenant_members
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin(auth.uid())
    OR user_id = auth.uid()
    OR (
      public.is_tenant_member(tenant_id, auth.uid())
      AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner'
    )
  );

DROP POLICY IF EXISTS tenant_members_update_policy ON public.tenant_members;
CREATE POLICY tenant_members_update_policy ON public.tenant_members
  FOR UPDATE TO authenticated
  USING (
    public.is_super_admin(auth.uid())
    OR (
      public.is_tenant_member(tenant_id, auth.uid())
      AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner'
      AND role <> 'owner'
    )
  )
  WITH CHECK (
    public.is_super_admin(auth.uid())
    OR (
      public.is_tenant_member(tenant_id, auth.uid())
      AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner'
      AND role <> 'owner'
    )
  );

DROP POLICY IF EXISTS tenant_members_delete_policy ON public.tenant_members;
CREATE POLICY tenant_members_delete_policy ON public.tenant_members
  FOR DELETE TO authenticated
  USING (
    public.is_super_admin(auth.uid())
    OR (
      public.is_tenant_member(tenant_id, auth.uid())
      AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner'
      AND role <> 'owner'
    )
  );
