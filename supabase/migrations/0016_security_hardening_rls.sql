-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0016: BLINDAGEM FINAL DE SEGURANÇA & RLS (PRÉ-GO-LIVE)
-- 1. Sanitiza view public_tenant_info (nunca expõe segredos de gateway/Z-API para anon)
-- 2. Bloqueia alteração de plano/assinatura SaaS por não-super-admins via trigger
-- 3. Fecha escalação de privilégio em tenant_members e tenants
-- 4. Cria RPCs SECURITY DEFINER (get_busy_slots e create_public_booking) sem PII
-- 5. Fecha vazamento de PII (OR auth.uid() IS NULL e user_metadata) em clients/appointments
-- 6. Fecha vazamento USING (true) em booking_payments
-- 7. Remove bypasses de UUIDs de demonstração (1111.../2222...) das policies
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. SANITIZAR VIEW PÚBLICA public_tenant_info (ZERO SEGREDOS EXPOSTOS PARA ANON)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_tenant_info AS
SELECT
    id,
    name,
    slug,
    segment,
    logo_url,
    (
        COALESCE(settings, '{}'::jsonb)
        - ARRAY[
            'depositMercadoPagoAccessToken',
            'depositAsaasApiKey',
            'depositEfiClientSecret',
            'depositEfiClientId',
            'depositStripeSecretKey',
            'zapiToken',
            'zapiClientToken',
            'zapiInstanceId'
        ]
    ) AS settings
FROM public.tenants
WHERE status = 'ativo';

GRANT SELECT ON public.public_tenant_info TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. TRIGGER DE PROTEÇÃO DE CAMPOS DE COBRANÇA SAAS EM public.tenants
-- Impede que qualquer usuário comum altere seu próprio plano/assinatura via API.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_tenant_saas_billing_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Permite alterações feitas por service_role/SQL Editor (auth.uid() IS NULL) ou Super Admin
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin(auth.uid()) THEN
        NEW.status := OLD.status;
        NEW.plan := OLD.plan;
        NEW.monthly_fee := OLD.monthly_fee;
        NEW.subscription_status := OLD.subscription_status;
        NEW.trial_ends_at := OLD.trial_ends_at;
        NEW.current_plan := OLD.current_plan;
        NEW.subscription_expires_at := OLD.subscription_expires_at;
        NEW.max_professionals := OLD.max_professionals;
        NEW.max_appointments_month := OLD.max_appointments_month;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_tenant_saas_billing_fields ON public.tenants;
CREATE TRIGGER trg_protect_tenant_saas_billing_fields
BEFORE UPDATE ON public.tenants
FOR EACH ROW
EXECUTE FUNCTION public.protect_tenant_saas_billing_fields();

-- ------------------------------------------------------------------------------
-- 3. FECHAR ESCALAÇÃO DE PRIVILÉGIO EM tenants E tenant_members
-- (Autocadastro continua funcionando 100% via RPC register_new_company SECURITY DEFINER)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS tenants_select_policy ON public.tenants;
CREATE POLICY tenants_select_policy ON public.tenants
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(id, auth.uid())
        OR (owner_email IS NOT NULL AND lower(owner_email) = lower(auth.jwt()->>'email'))
    );

DROP POLICY IF EXISTS tenants_insert_policy ON public.tenants;
CREATE POLICY tenants_insert_policy ON public.tenants
    FOR INSERT TO authenticated
    WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS tenants_update_policy ON public.tenants;
CREATE POLICY tenants_update_policy ON public.tenants
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR (
            public.is_tenant_member(id, auth.uid())
            AND public.get_user_role_in_tenant(id, auth.uid()) IN ('owner', 'manager')
        )
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR (
            public.is_tenant_member(id, auth.uid())
            AND public.get_user_role_in_tenant(id, auth.uid()) IN ('owner', 'manager')
        )
    );

DROP POLICY IF EXISTS tenant_members_insert_policy ON public.tenant_members;
CREATE POLICY tenant_members_insert_policy ON public.tenant_members
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR (
            public.is_tenant_member(tenant_id, auth.uid())
            AND public.get_user_role_in_tenant(tenant_id, auth.uid()) = 'owner'
        )
    );

-- ------------------------------------------------------------------------------
-- 4. RPCs SEGURAS (SECURITY DEFINER) PARA AGENDAMENTO PÚBLICO SEM EXPOR PII
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_busy_slots(
    p_tenant_id UUID,
    p_date_start TIMESTAMPTZ,
    p_date_end TIMESTAMPTZ
)
RETURNS TABLE (
    scheduled_at TIMESTAMPTZ,
    duration_minutes INT,
    professional_id UUID,
    professional_name VARCHAR
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        a.scheduled_at,
        COALESCE(a.duration_minutes, 30)::INT AS duration_minutes,
        a.professional_id,
        a.professional_name
    FROM public.appointments a
    WHERE a.tenant_id = p_tenant_id
      AND a.scheduled_at >= p_date_start
      AND a.scheduled_at <= p_date_end
      AND a.status NOT IN ('CANCELADO', 'NAO_COMPARECEU');
$$;

GRANT EXECUTE ON FUNCTION public.get_busy_slots(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_public_booking(
    p_tenant_id UUID,
    p_client_name TEXT,
    p_client_phone TEXT,
    p_client_email TEXT DEFAULT NULL,
    p_service_id UUID DEFAULT NULL,
    p_service_name TEXT DEFAULT 'Serviço',
    p_professional_id UUID DEFAULT NULL,
    p_professional_name TEXT DEFAULT 'Profissional',
    p_scheduled_at TIMESTAMPTZ DEFAULT NULL,
    p_duration_minutes INT DEFAULT 45,
    p_price NUMERIC DEFAULT 0,
    p_status TEXT DEFAULT 'CONFIRMADO',
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_client_id UUID;
    v_conflict_count INT;
    v_end_time TIMESTAMPTZ;
    v_apt public.appointments;
    v_clean_phone TEXT;
BEGIN
    IF p_tenant_id IS NULL THEN
        RAISE EXCEPTION 'Estabelecimento inválido.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND status = 'ativo') THEN
        RAISE EXCEPTION 'Estabelecimento não encontrado ou inativo.';
    END IF;

    IF p_client_name IS NULL OR length(trim(p_client_name)) < 2 THEN
        RAISE EXCEPTION 'Nome do cliente inválido.';
    END IF;

    IF p_scheduled_at IS NULL THEN
        RAISE EXCEPTION 'Data e horário inválidos.';
    END IF;

    IF p_scheduled_at < (now() - interval '5 minutes') THEN
        RAISE EXCEPTION 'HORARIO_INDISPONIVEL: Não é permitido agendar horários que já passaram.';
    END IF;

    v_end_time := p_scheduled_at + make_interval(mins => GREATEST(COALESCE(p_duration_minutes, 30), 5));

    -- Checagem atômica de conflito de horário
    SELECT count(*) INTO v_conflict_count
    FROM public.appointments a
    WHERE a.tenant_id = p_tenant_id
      AND a.status NOT IN ('CANCELADO', 'NAO_COMPARECEU')
      AND (
          p_professional_name IS NULL
          OR p_professional_name IN ('Qualquer Profissional', 'any', '')
          OR a.professional_name = p_professional_name
      )
      AND a.scheduled_at < v_end_time
      AND (a.scheduled_at + make_interval(mins => COALESCE(a.duration_minutes, 30))) > p_scheduled_at;

    IF v_conflict_count > 0 THEN
        RAISE EXCEPTION 'HORARIO_INDISPONIVEL: Este horário acabou de ser reservado. Por favor, escolha outro horário.';
    END IF;

    -- Localiza ou cria cliente vinculado ao tenant
    v_clean_phone := COALESCE(trim(p_client_phone), '');
    IF v_clean_phone <> '' THEN
        SELECT id INTO v_client_id
        FROM public.clients
        WHERE tenant_id = p_tenant_id AND phone = v_clean_phone
        LIMIT 1;
    END IF;

    IF v_client_id IS NULL AND p_client_email IS NOT NULL AND trim(p_client_email) <> '' THEN
        SELECT id INTO v_client_id
        FROM public.clients
        WHERE tenant_id = p_tenant_id AND lower(email) = lower(trim(p_client_email))
        LIMIT 1;
    END IF;

    IF v_client_id IS NULL THEN
        INSERT INTO public.clients (
            tenant_id,
            user_id,
            name,
            phone,
            email,
            favorite_service,
            status
        )
        VALUES (
            p_tenant_id,
            auth.uid(),
            trim(p_client_name),
            v_clean_phone,
            NULLIF(trim(COALESCE(p_client_email, '')), ''),
            p_service_name,
            'Ativo'
        )
        RETURNING id INTO v_client_id;
    END IF;

    INSERT INTO public.appointments (
        tenant_id,
        client_id,
        client_name,
        client_phone,
        service_id,
        service_name,
        professional_id,
        professional_name,
        scheduled_at,
        duration_minutes,
        price,
        status,
        notes
    )
    VALUES (
        p_tenant_id,
        v_client_id,
        trim(p_client_name),
        v_clean_phone,
        p_service_id,
        COALESCE(p_service_name, 'Serviço'),
        p_professional_id,
        COALESCE(p_professional_name, 'Profissional'),
        p_scheduled_at,
        GREATEST(COALESCE(p_duration_minutes, 45), 5),
        COALESCE(p_price, 0),
        COALESCE(p_status, 'CONFIRMADO'),
        p_notes
    )
    RETURNING * INTO v_apt;

    RETURN jsonb_build_object(
        'id', v_apt.id,
        'tenant_id', v_apt.tenant_id,
        'client_id', v_apt.client_id,
        'service_id', v_apt.service_id,
        'professional_id', v_apt.professional_id,
        'client_name', v_apt.client_name,
        'client_phone', v_apt.client_phone,
        'service_name', v_apt.service_name,
        'professional_name', v_apt.professional_name,
        'scheduled_at', v_apt.scheduled_at,
        'duration_minutes', v_apt.duration_minutes,
        'price', v_apt.price,
        'status', v_apt.status,
        'notes', v_apt.notes
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_public_booking(
    UUID, TEXT, TEXT, TEXT, UUID, TEXT, UUID, TEXT, TIMESTAMPTZ, INT, NUMERIC, TEXT, TEXT
) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- 5. BLINDAGEM DE public.clients E public.appointments (ZERO PII PARA ANON / SEM user_metadata)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS clients_select_policy ON public.clients;
CREATE POLICY clients_select_policy ON public.clients
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR user_id = auth.uid()
        OR (email IS NOT NULL AND lower(email) = lower(auth.jwt()->>'email'))
    );

DROP POLICY IF EXISTS clients_insert_policy ON public.clients;
DROP POLICY IF EXISTS clients_insert_anon_policy ON public.clients;
DROP POLICY IF EXISTS clients_insert_auth_policy ON public.clients;
CREATE POLICY clients_insert_policy ON public.clients
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR user_id = auth.uid()
    );

DROP POLICY IF EXISTS clients_update_policy ON public.clients;
CREATE POLICY clients_update_policy ON public.clients
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR user_id = auth.uid()
        OR (email IS NOT NULL AND lower(email) = lower(auth.jwt()->>'email'))
    );

DROP POLICY IF EXISTS clients_delete_policy ON public.clients;
CREATE POLICY clients_delete_policy ON public.clients
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS appointments_select_policy ON public.appointments;
CREATE POLICY appointments_select_policy ON public.appointments
    FOR SELECT TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR client_id IN (
            SELECT c.id FROM public.clients c
            WHERE c.user_id = auth.uid()
               OR (c.email IS NOT NULL AND lower(c.email) = lower(auth.jwt()->>'email'))
        )
    );

DROP POLICY IF EXISTS appointments_insert_policy ON public.appointments;
DROP POLICY IF EXISTS appointments_insert_anon_policy ON public.appointments;
DROP POLICY IF EXISTS appointments_insert_auth_policy ON public.appointments;
CREATE POLICY appointments_insert_policy ON public.appointments
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR (
            tenant_id IS NOT NULL
            AND client_name IS NOT NULL AND length(trim(client_name)) >= 2
            AND scheduled_at IS NOT NULL
        )
    );

DROP POLICY IF EXISTS appointments_update_policy ON public.appointments;
CREATE POLICY appointments_update_policy ON public.appointments
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR client_id IN (
            SELECT c.id FROM public.clients c
            WHERE c.user_id = auth.uid()
               OR (c.email IS NOT NULL AND lower(c.email) = lower(auth.jwt()->>'email'))
        )
    );

DROP POLICY IF EXISTS appointments_delete_policy ON public.appointments;
CREATE POLICY appointments_delete_policy ON public.appointments
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
        OR client_id IN (
            SELECT c.id FROM public.clients c
            WHERE c.user_id = auth.uid()
               OR (c.email IS NOT NULL AND lower(c.email) = lower(auth.jwt()->>'email'))
        )
    );

-- ------------------------------------------------------------------------------
-- 6. FECHAR VAZAMENTO USING (true) EM public.booking_payments
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Publico pode consultar seu proprio pagamento de agendamento" ON public.booking_payments;

DROP POLICY IF EXISTS "Publico pode criar registros de pagamento de agendamento" ON public.booking_payments;
CREATE POLICY "Publico pode criar registros de pagamento de agendamento"
    ON public.booking_payments
    FOR INSERT TO anon, authenticated
    WITH CHECK (
        tenant_id IS NOT NULL
        AND deposit_amount >= 0
        AND payment_status = 'pendente'
    );

-- ------------------------------------------------------------------------------
-- 7. REMOVER BYPASSES DE UUID DEMO (1111.../2222...) DAS POLICIES DE 0003
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS services_insert_policy ON public.services;
CREATE POLICY services_insert_policy ON public.services
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS services_update_policy ON public.services;
CREATE POLICY services_update_policy ON public.services
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS services_delete_policy ON public.services;
CREATE POLICY services_delete_policy ON public.services
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS professionals_insert_policy ON public.professionals;
CREATE POLICY professionals_insert_policy ON public.professionals
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS professionals_update_policy ON public.professionals;
CREATE POLICY professionals_update_policy ON public.professionals
    FOR UPDATE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS professionals_delete_policy ON public.professionals;
CREATE POLICY professionals_delete_policy ON public.professionals
    FOR DELETE TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS financial_transactions_policy ON public.financial_transactions;
CREATE POLICY financial_transactions_policy ON public.financial_transactions
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS stock_products_policy ON public.stock_products;
CREATE POLICY stock_products_policy ON public.stock_products
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );

DROP POLICY IF EXISTS stock_movements_policy ON public.stock_movements;
CREATE POLICY stock_movements_policy ON public.stock_movements
    FOR ALL TO authenticated
    USING (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    )
    WITH CHECK (
        public.is_super_admin(auth.uid())
        OR public.is_tenant_member(tenant_id, auth.uid())
    );
