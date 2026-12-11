-- ==============================================================================
-- MIGRATION 0021: Modo Preço Visível vs Venda Consultiva (Avaliação Presencial / Online Meet)
-- 1. Adiciona pricing_mode, consultation_modalities, consultation_fee e online_meeting_url em public.services
-- 2. Adiciona booking_modality, meeting_url e is_consultation em public.appointments
-- 3. 100% retrocompatível: todos os serviços existentes permanecem pricing_mode = 'fixed'
-- ==============================================================================

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS pricing_mode TEXT NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS consultation_modalities TEXT[] NOT NULL DEFAULT ARRAY['presencial']::text[],
  ADD COLUMN IF NOT EXISTS consultation_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS online_meeting_url TEXT;

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS booking_modality TEXT NOT NULL DEFAULT 'presencial',
  ADD COLUMN IF NOT EXISTS meeting_url TEXT,
  ADD COLUMN IF NOT EXISTS is_consultation BOOLEAN NOT NULL DEFAULT false;
