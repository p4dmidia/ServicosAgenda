import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

async function writeAuditLog(
  supabaseAdmin: any,
  params: {
    tenantId?: string | null;
    userId: string;
    action: string;
    resource: string;
    resourceId?: string | null;
    details?: Record<string, unknown>;
  }
) {
  if (!params.tenantId) return;
  try {
    await supabaseAdmin.from('audit_logs').insert({
      tenant_id: params.tenantId,
      user_id: params.userId,
      action: params.action,
      resource: params.resource,
      resource_id: params.resourceId || null,
      details: params.details || {},
    });
  } catch (err) {
    console.warn('[super-admin-actions] audit_log warning:', err);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: 'Variáveis Supabase ausentes.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) {
    return jsonResponse({ success: false, error: 'Token de sessão ausente.' }, 401);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: caller },
    error: authErr,
  } = await supabaseAdmin.auth.getUser(jwt);

  if (authErr || !caller) {
    return jsonResponse({ success: false, error: 'Sessão inválida ou expirada.' }, 401);
  }

  const { data: superAdminRow } = await supabaseAdmin
    .from('super_admins')
    .select('user_id')
    .eq('user_id', caller.id)
    .maybeSingle();

  if (!superAdminRow) {
    return jsonResponse({ success: false, error: 'Acesso restrito ao Super Admin.' }, 403);
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ success: false, error: 'Payload JSON inválido.' }, 400);
  }

  const action = String(body?.action || '').trim();

  try {
    // 1. DELETE TENANT (real delete with service_role + verification)
    if (action === 'delete_tenant') {
      const tenantId = String(body?.tenantId || '').trim();
      if (!tenantId) {
        return jsonResponse({ success: false, error: 'ID da empresa não informado.' }, 400);
      }

      const { data: existing } = await supabaseAdmin
        .from('tenants')
        .select('id, name, slug')
        .eq('id', tenantId)
        .maybeSingle();

      if (!existing) {
        return jsonResponse({ success: false, error: 'Empresa não encontrada no banco.' }, 404);
      }

      const { data: deletedRows, error: delErr } = await supabaseAdmin
        .from('tenants')
        .delete()
        .eq('id', tenantId)
        .select('id');

      if (delErr) {
        return jsonResponse(
          { success: false, error: `Falha ao excluir empresa: ${delErr.message}` },
          500
        );
      }

      if (!deletedRows || deletedRows.length === 0) {
        return jsonResponse(
          { success: false, error: 'Nenhuma linha foi excluída do banco de dados.' },
          500
        );
      }

      return jsonResponse({
        success: true,
        deletedId: existing.id,
        name: existing.name,
      });
    }

    // 2. UPDATE TENANT BILLING / PLAN / TRIAL
    if (action === 'update_tenant_billing') {
      const tenantId = String(body?.tenantId || '').trim();
      if (!tenantId) {
        return jsonResponse({ success: false, error: 'ID da empresa não informado.' }, 400);
      }

      const payload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (body.plan !== undefined) payload.plan = body.plan;
      if (body.currentPlan !== undefined) payload.current_plan = body.currentPlan;
      if (body.monthlyFee !== undefined) payload.monthly_fee = Number(body.monthlyFee) || 0;
      if (body.subscriptionStatus !== undefined) payload.subscription_status = body.subscriptionStatus;
      if (body.trialEndsAt !== undefined) payload.trial_ends_at = body.trialEndsAt;
      if (body.maxProfessionals !== undefined) payload.max_professionals = body.maxProfessionals;
      if (body.maxAppointmentsMonth !== undefined) payload.max_appointments_month = body.maxAppointmentsMonth;

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('tenants')
        .update(payload)
        .eq('id', tenantId)
        .select('id, name, plan, current_plan, monthly_fee, subscription_status, trial_ends_at')
        .maybeSingle();

      if (updErr || !updated) {
        return jsonResponse(
          { success: false, error: updErr?.message || 'Empresa não encontrada ou não atualizada.' },
          500
        );
      }

      await writeAuditLog(supabaseAdmin, {
        tenantId,
        userId: caller.id,
        action: 'UPDATE_TENANT_BILLING',
        resource: 'tenants',
        resourceId: tenantId,
        details: {
          actorEmail: caller.email,
          plan: updated.plan,
          monthlyFee: updated.monthly_fee,
          subscriptionStatus: updated.subscription_status,
          trialEndsAt: updated.trial_ends_at,
        },
      });

      return jsonResponse({ success: true, tenant: updated });
    }

    // 3. TOGGLE TENANT STATUS (ativo / suspenso)
    if (action === 'toggle_tenant_status') {
      const tenantId = String(body?.tenantId || '').trim();
      const status = String(body?.status || '').trim();
      if (!tenantId || !['ativo', 'suspenso'].includes(status)) {
        return jsonResponse({ success: false, error: 'Parâmetros inválidos.' }, 400);
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('tenants')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', tenantId)
        .select('id, name, status')
        .maybeSingle();

      if (updErr || !updated) {
        return jsonResponse(
          { success: false, error: updErr?.message || 'Não foi possível alterar status da empresa.' },
          500
        );
      }

      await writeAuditLog(supabaseAdmin, {
        tenantId,
        userId: caller.id,
        action: status === 'suspenso' ? 'SUSPEND_TENANT' : 'ACTIVATE_TENANT',
        resource: 'tenants',
        resourceId: tenantId,
        details: { actorEmail: caller.email, status, name: updated.name },
      });

      return jsonResponse({ success: true, tenant: updated });
    }

    // 4. LIST ALL SUPPORT TICKETS (global)
    if (action === 'list_support_tickets') {
      const { data, error } = await supabaseAdmin
        .from('support_tickets')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) {
        return jsonResponse({ success: false, error: error.message }, 500);
      }

      const tickets = (data || []).map((row: any) => ({
        id: row.id,
        tenantId: row.tenant_id,
        subject: row.subject || 'Sem assunto',
        description: row.description || '',
        status: row.status || 'Aberto',
        createdAt: row.created_at
          ? new Date(row.created_at).toLocaleString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Agora',
      }));

      return jsonResponse({ success: true, tickets });
    }

    // 5. UPDATE SUPPORT TICKET STATUS
    if (action === 'update_ticket_status') {
      const ticketId = String(body?.ticketId || '').trim();
      const status = String(body?.status || '').trim();
      if (!ticketId || !['Aberto', 'Em Atendimento', 'Resolvido'].includes(status)) {
        return jsonResponse({ success: false, error: 'Parâmetros inválidos.' }, 400);
      }

      const { data: updated, error } = await supabaseAdmin
        .from('support_tickets')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', ticketId)
        .select('id, tenant_id, subject, status')
        .maybeSingle();

      if (error || !updated) {
        return jsonResponse(
          { success: false, error: error?.message || 'Chamado não encontrado.' },
          500
        );
      }

      await writeAuditLog(supabaseAdmin, {
        tenantId: updated.tenant_id,
        userId: caller.id,
        action: 'UPDATE_SUPPORT_TICKET',
        resource: 'support_tickets',
        resourceId: ticketId,
        details: { actorEmail: caller.email, subject: updated.subject, status },
      });

      return jsonResponse({ success: true, ticket: updated });
    }

    // 6. LIST GLOBAL AUDIT LOGS
    if (action === 'list_audit_logs') {
      const limit = Math.min(200, Math.max(10, Number(body?.limit) || 100));
      const { data, error } = await supabaseAdmin
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        return jsonResponse({ success: false, error: error.message }, 500);
      }

      const logs = (data || []).map((row: any) => ({
        id: row.id,
        tenantId: row.tenant_id || null,
        userId: row.user_id || null,
        action: row.action,
        resource: row.resource,
        resourceId: row.resource_id || null,
        details: row.details && typeof row.details === 'object' ? row.details : {},
        createdAt: row.created_at,
      }));

      return jsonResponse({ success: true, logs });
    }

    return jsonResponse({ success: false, error: `Ação desconhecida: ${action}` }, 400);
  } catch (err: any) {
    console.error('[super-admin-actions] Error:', err);
    return jsonResponse(
      { success: false, error: err?.message || 'Erro interno no servidor.' },
      500
    );
  }
});
