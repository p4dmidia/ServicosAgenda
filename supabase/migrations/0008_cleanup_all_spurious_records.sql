-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0008: LIMPEZA COMPLETA DE DADOS RESIDUAIS DE TESTE
-- ==============================================================================

-- 1. Remove qualquer profissional de teste (ex: Marcos) que tenha sido gravado nos tenants de seed
DELETE FROM public.professionals
WHERE (name ILIKE '%Marcos%' OR name ILIKE '%Barbeiro%')
  AND tenant_id IN (
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222'
  );

-- 2. Remove qualquer serviço de teste (ex: Corte de cabelo Degradê) gravado nos tenants de seed
DELETE FROM public.services
WHERE name ILIKE '%corte%'
  AND tenant_id = '11111111-1111-1111-1111-111111111111';

-- 3. Garante que empresas reais tenham seus próprios tenants isolados
