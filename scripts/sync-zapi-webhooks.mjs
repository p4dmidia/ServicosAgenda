/**
 * Rotina única de sincronização de webhooks Z-API -> Supabase Edge Function (`zapi-webhook`).
 *
 * Uso:
 *   $env:SUPABASE_URL="https://SEU_PROJETO.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="SEU_SERVICE_ROLE_KEY"
 *   node scripts/sync-zapi-webhooks.mjs
 *
 * Nenhuma chave fica salva no código.
 */

const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!supabaseUrl || !serviceRoleKey) {
  console.error(
    'Erro: defina as variáveis de ambiente SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY antes de executar.'
  );
  process.exit(1);
}

async function main() {
  const res = await fetch(
    `${supabaseUrl}/rest/v1/tenants?select=id,name,slug,status,webhook_token,settings`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
    }
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Falha ao consultar public.tenants (${res.status}): ${body}`);
  }

  const tenants = await res.json();
  const tenantsWithZapi = tenants.filter((t) => {
    const s = t.settings || {};
    return Boolean(String(s.zapiInstanceId || '').trim() && String(s.zapiToken || '').trim());
  });

  console.log(`Total de empresas no banco: ${tenants.length}`);
  console.log(`Empresas com Z-API configurada: ${tenantsWithZapi.length}`);

  if (tenantsWithZapi.length === 0) {
    console.log('Nenhuma empresa possui zapiInstanceId e zapiToken configurados em tenants.settings.');
    return;
  }

  const results = [];

  for (const tenant of tenantsWithZapi) {
    const s = tenant.settings || {};
    const instanceId = String(s.zapiInstanceId || '').trim();
    const token = String(s.zapiToken || '').trim();
    const clientToken = String(s.zapiClientToken || '').trim();
    const webhookToken = String(tenant.webhook_token || '').trim();

    if (!webhookToken) {
      results.push({
        tenant: tenant.name,
        slug: tenant.slug,
        status: 'ERRO',
        detail: 'Coluna webhook_token vazia — aplique a migration 0018 primeiro.',
      });
      continue;
    }

    const targetWebhook = `${supabaseUrl}/functions/v1/zapi-webhook/${encodeURIComponent(
      tenant.slug || tenant.id
    )}?token=${encodeURIComponent(webhookToken)}`;

    const headers = { 'Content-Type': 'application/json' };
    if (clientToken) {
      headers['Client-Token'] = clientToken;
    }

    try {
      const zapiRes = await fetch(
        `https://api.z-api.io/instances/${instanceId}/token/${token}/update-webhook-received`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({ value: targetWebhook }),
        }
      );
      const zapiData = await zapiRes.json().catch(() => ({}));

      results.push({
        tenant: tenant.name,
        slug: tenant.slug,
        status: zapiRes.ok ? 'ATUALIZADA' : 'ERRO',
        detail: zapiRes.ok
          ? `HTTP ${zapiRes.status}`
          : zapiData?.message || zapiData?.error || `HTTP ${zapiRes.status}`,
      });
    } catch (err) {
      results.push({
        tenant: tenant.name,
        slug: tenant.slug,
        status: 'ERRO',
        detail: err?.message || 'Erro de rede ao comunicar com a Z-API',
      });
    }
  }

  console.table(results);
}

main().catch((err) => {
  console.error('[sync-zapi-webhooks] Falha:', err.message);
  process.exit(1);
});
