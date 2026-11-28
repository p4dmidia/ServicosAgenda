-- ==============================================================================
-- SERVIÇOS AGENDA - MIGRATION 0004: ISOLAMENTO E LIMPEZA DE SEED DEMO
-- Garante que serviços mock de demonstração não apareçam para tenants reais/customizados
-- ==============================================================================

-- 1. Se o tenant '22222222-2222-2222-2222-222222222222' tiver sido renomeado para outra empresa
-- (ex: Barbearia do Zé), removemos os serviços mock do seed inicial que pertenciam à Dom Camilo
DO $$
BEGIN
    -- Se o tenant 22222222-2222-2222-2222-222222222222 não tiver mais o slug 'dom-camilo'
    IF EXISTS (
        SELECT 1 FROM public.tenants 
        WHERE id = '22222222-2222-2222-2222-222222222222' 
          AND slug <> 'dom-camilo'
    ) THEN
        DELETE FROM public.services 
        WHERE tenant_id = '22222222-2222-2222-2222-222222222222'
          AND name IN ('Corte Degradê na Tesoura & Máquina', 'Barboterapia Tradicional com Toalha Quente');

        DELETE FROM public.professionals 
        WHERE tenant_id = '22222222-2222-2222-2222-222222222222'
          AND name IN ('Camilo Augusto', 'Barbeiro Principal');
    END IF;

    -- Se o tenant 11111111-1111-1111-1111-111111111111 não tiver mais o slug 'bella-vita'
    IF EXISTS (
        SELECT 1 FROM public.tenants 
        WHERE id = '11111111-1111-1111-1111-111111111111' 
          AND slug <> 'bella-vita'
    ) THEN
        DELETE FROM public.services 
        WHERE tenant_id = '11111111-1111-1111-1111-111111111111'
          AND name IN ('Limpeza de Pele Profunda', 'Botox Facial (Área Completa)', 'Massagem Modeladora & Drenagem');

        DELETE FROM public.professionals 
        WHERE tenant_id = '11111111-1111-1111-1111-111111111111'
          AND name IN ('Dra. Fernanda Lins', 'Dra. Camila Duarte', 'Especialista Principal');
    END IF;
END $$;
