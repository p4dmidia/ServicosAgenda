-- ==============================================================================
-- MIGRATION 0020: Campos completos do perfil profissional
-- Adiciona matrícula/registro (CRM, CRO, CRBM, etc.), especialidades, endereço,
-- Instagram e bio em public.professionals de forma 100% retrocompatível.
-- ==============================================================================

ALTER TABLE public.professionals
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS specialties TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS instagram TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT;
