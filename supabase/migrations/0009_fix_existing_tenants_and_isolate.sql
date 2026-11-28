-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0009: AJUSTE DEFINITIVO DOS CADASTROS EXISTENTES
-- ==============================================================================

-- 1. CRIAÇÃO DE TENANTS REAIS PARA USUÁRIOS QUE NÃO POSSUEM TENANT PRÓPRIO
-- Garante que cada usuário em auth.users (não super admin) tenha seu próprio tenant registrado
DO $$
DECLARE
    u RECORD;
    new_tenant_id UUID;
    b_name TEXT;
    b_segment TEXT;
    b_slug TEXT;
BEGIN
    FOR u IN 
        SELECT id, email, raw_user_meta_data 
        FROM auth.users
        WHERE email NOT IN ('admin@servicosagenda.com', 'admin@admin.com')
    LOOP
        -- Extrai o nome da empresa e o segmento dos metadados do usuário
        b_name := COALESCE(u.raw_user_meta_data->>'business_name', u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1));
        b_segment := COALESCE(u.raw_user_meta_data->>'business_segment', 'barbearia');
        b_slug := lower(regexp_replace(b_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || floor(random() * 8999 + 1000)::text;

        -- Se o usuário não tiver um tenant com seu owner_email, cria um novo com UUID exclusivo
        IF NOT EXISTS (
            SELECT 1 FROM public.tenants WHERE owner_email = u.email
        ) THEN
            new_tenant_id := gen_random_uuid();

            INSERT INTO public.tenants (
                id,
                name,
                slug,
                segment,
                status,
                plan,
                monthly_fee,
                owner_name,
                owner_email,
                owner_phone,
                address,
                settings
            ) VALUES (
                new_tenant_id,
                b_name,
                b_slug,
                b_segment,
                'ativo',
                'Pro',
                197.00,
                COALESCE(u.raw_user_meta_data->>'full_name', b_name),
                u.email,
                COALESCE(u.raw_user_meta_data->>'phone', ''),
                'Endereço Principal',
                jsonb_build_object(
                    'allow_signal_booking', true,
                    'signal_amount', CASE WHEN b_segment = 'barbearia' THEN 25.0 ELSE 40.0 END,
                    'primary_color', CASE WHEN b_segment = 'barbearia' THEN '#b45309' ELSE '#7c3aed' END,
                    'reminder_hours_before', jsonb_build_array(24, 2),
                    'segment', b_segment
                )
            );

            -- Vincula o usuário como 'owner' desse novo tenant
            INSERT INTO public.tenant_members (tenant_id, user_id, role)
            VALUES (new_tenant_id, u.id, 'owner')
            ON CONFLICT (tenant_id, user_id) DO NOTHING;
        ELSE
            -- Se o tenant já existe, garante que o tenant_member está vinculado
            SELECT id INTO new_tenant_id FROM public.tenants WHERE owner_email = u.email LIMIT 1;
            
            INSERT INTO public.tenant_members (tenant_id, user_id, role)
            VALUES (new_tenant_id, u.id, 'owner')
            ON CONFLICT (tenant_id, user_id) DO NOTHING;
        END IF;
    END LOOP;
END $$;

-- 2. DESVINCULAR USUÁRIOS COMUNS DOS TENANTS DE DEMONSTRAÇÃO
DELETE FROM public.tenant_members
WHERE tenant_id IN (
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222'
)
AND user_id NOT IN (
    SELECT user_id FROM public.super_admins
);

-- 3. REMOVER SERVIÇOS E PROFISSIONAIS ESPÚRIOS GRAVADOS NOS TENANTS DEMO
DELETE FROM public.professionals
WHERE name ILIKE '%Marcos%'
  AND tenant_id IN (
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222'
  );

DELETE FROM public.services
WHERE name ILIKE '%corte%'
  AND tenant_id = '11111111-1111-1111-1111-111111111111';

-- 4. POLÍTICAS RLS DE ISOLAMENTO E CADASTRO
DROP POLICY IF EXISTS tenants_insert_policy ON public.tenants;
CREATE POLICY tenants_insert_policy ON public.tenants
    FOR INSERT TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS tenant_members_insert_policy ON public.tenant_members;
CREATE POLICY tenant_members_insert_policy ON public.tenant_members
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS tenants_select_policy ON public.tenants;
CREATE POLICY tenants_select_policy ON public.tenants
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(id, auth.uid())
        OR owner_email = (auth.jwt() ->> 'email')
    );
