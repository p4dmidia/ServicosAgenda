CREATE OR REPLACE FUNCTION public.register_new_company(
  p_business_name TEXT,
  p_segment TEXT,
  p_owner_name TEXT,
  p_owner_phone TEXT DEFAULT NULL
)
RETURNS public.tenants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_slug TEXT;
  v_tenant public.tenants;
  v_existing_count INT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  SELECT count(*) INTO v_existing_count
  FROM public.tenant_members
  WHERE user_id = v_user_id AND role = 'owner';

  IF v_existing_count > 0 THEN
    RAISE EXCEPTION 'Este usuário já possui uma empresa cadastrada.';
  END IF;

  IF p_business_name IS NULL OR length(trim(p_business_name)) < 2 THEN
    RAISE EXCEPTION 'Nome do estabelecimento inválido.';
  END IF;

  v_slug := lower(regexp_replace(p_business_name, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := trim(both '-' from v_slug);
  IF v_slug = '' THEN v_slug := 'empresa'; END IF;
  v_slug := v_slug || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 5);

  INSERT INTO public.tenants (name, slug, segment, status, plan, monthly_fee, owner_name, owner_phone, owner_email)
  VALUES (
    p_business_name, v_slug, coalesce(p_segment, 'outro'), 'ativo', 'Trial', 0,
    p_owner_name, p_owner_phone, (SELECT email FROM auth.users WHERE id = v_user_id)
  )
  RETURNING * INTO v_tenant;

  INSERT INTO public.tenant_members (tenant_id, user_id, role)
  VALUES (v_tenant.id, v_user_id, 'owner');

  INSERT INTO public.profiles (id, full_name, phone)
  VALUES (v_user_id, p_owner_name, p_owner_phone)
  ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone;

  RETURN v_tenant;
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_new_company(TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.register_new_company(TEXT, TEXT, TEXT, TEXT) FROM anon;
