-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0007: LIMPEZA DE ASSOCIAÇÕES ESPÚRIAS DE TENANTS
-- Remove vínculos indevidos de membros aos tenants de demonstração ('dom-camilo' e 'bella-vita')
-- ==============================================================================

-- 1. Remove qualquer vínculo de usuários comuns com os tenants de mock / demo padrão
DELETE FROM public.tenant_members
WHERE tenant_id IN (
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222'
)
AND user_id NOT IN (
    SELECT user_id FROM public.super_admins
);

-- 2. Garante que se houver tenants órfãos com nome 'Barbearia do Zé' criados sem dono correto, eles sejam desvinculados
DELETE FROM public.tenant_members tm
USING public.tenants t
WHERE tm.tenant_id = t.id
  AND (t.name ILIKE '%Barbearia do Zé%' OR t.slug ILIKE '%barbearia-do-ze%')
  AND t.owner_email <> (SELECT email FROM auth.users WHERE id = tm.user_id LIMIT 1);
