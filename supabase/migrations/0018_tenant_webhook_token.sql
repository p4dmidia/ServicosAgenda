-- ==============================================================================
-- MIGRATION 0018: Token secreto de proteção por empresa para Webhook Z-API
-- ==============================================================================
-- Garante que apenas chamadas autenticadas com o token exclusivo do tenant
-- sejam aceitas pela Edge Function `zapi-webhook` (HTTP 401 caso contrário).
-- A view pública `public_tenant_info` NÃO expõe esta coluna.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS webhook_token TEXT;

UPDATE public.tenants
SET webhook_token = encode(extensions.gen_random_bytes(24), 'hex')
WHERE webhook_token IS NULL OR trim(webhook_token) = '';

ALTER TABLE public.tenants
  ALTER COLUMN webhook_token SET DEFAULT encode(extensions.gen_random_bytes(24), 'hex'),
  ALTER COLUMN webhook_token SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_webhook_token_unique
  ON public.tenants (webhook_token);
