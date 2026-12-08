import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
};

const VALID_ROLES = new Set([
  'owner',
  'gerente',
  'recepcionista',
  'profissional',
  'financeiro',
  'personalizado',
]);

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
    actorUserId: string;
    actorEmail?: string;
    tenantId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  }
) {
  if (!params.tenantId) return;
  try {
    await supabaseAdmin.from('audit_logs').insert({
      tenant_id: params.tenantId,
      user_id: params.actorUserId,
      action: params.action,
      resource: params.entityType,
      resource_id: params.entityId || null,
      details: {
        actorEmail: params.actorEmail || null,
        ...(params.details || {}),
      },
    });
  } catch {
    // Non-blocking audit insert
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
    return jsonResponse(
      { success: false, error: 'Variáveis de ambiente do Supabase ausentes na Edge Function.' },
      500
    );
  }

  const authHeader = req.headers.get('Authorization') || '';
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!jwt) {
    return jsonResponse({ success: false, error: 'Token de sessão ausente.' }, 401);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Validate caller identity via Supabase Auth
  const {
    data: { user: caller },
    error: authErr,
  } = await supabaseAdmin.auth.getUser(jwt);

  if (authErr || !caller) {
    return jsonResponse({ success: false, error: 'Sessão inválida ou expirada.' }, 401);
  }

  // 2. Check if caller is Super Admin
  const { data: superAdminRow } = await supabaseAdmin
    .from('super_admins')
    .select('user_id')
    .eq('user_id', caller.id)
    .maybeSingle();

  const isSuperAdmin = Boolean(superAdminRow);

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ success: false, error: 'Payload JSON inválido.' }, 400);
  }

  const action = String(body?.action || '').trim();

  // Helper: verifies caller can manage a given tenant
  const assertCanManageTenant = async (tenantId: string): Promise<boolean> => {
    if (isSuperAdmin) return true;
    if (!tenantId) return false;

    const { data: membership } = await supabaseAdmin
      .from('tenant_members')
      .select('id, role, is_active')
      .eq('tenant_id', tenantId)
      .eq('user_id', caller.id)
      .maybeSingle();

    return Boolean(
      membership &&
        membership.role === 'owner' &&
        membership.is_active !== false
    );
  };

  try {
    // =========================================================================
    // ACTION: LIST
    // =========================================================================
    if (action === 'list') {
      const tenantId = body?.tenantId ? String(body.tenantId).trim() : '';
      const scopeAll = Boolean(body?.scope === 'all' || !tenantId);

      if (scopeAll && !isSuperAdmin) {
        return jsonResponse(
          { success: false, error: 'Apenas Super Admin pode listar usuários de todas as empresas.' },
          403
        );
      }

      if (!scopeAll) {
        const allowed = await assertCanManageTenant(tenantId);
        if (!allowed) {
          return jsonResponse(
            { success: false, error: 'Sem permissão para visualizar a equipe desta empresa.' },
            403
          );
        }
      }

      let query = supabaseAdmin
        .from('tenant_members')
        .select(
          'id, tenant_id, user_id, role, permissions, professional_id, is_active, display_name, email, created_at, updated_at, tenants(id, name, slug), professionals(id, name)'
        )
        .order('created_at', { ascending: false });

      if (!scopeAll && tenantId) {
        query = query.eq('tenant_id', tenantId);
      }

      const { data: rows, error: listErr } = await query;
      if (listErr) {
        return jsonResponse(
          { success: false, error: `Erro ao consultar equipe: ${listErr.message}` },
          500
        );
      }

      // Enrich with profiles & super_admins flags
      const userIds = Array.from(new Set((rows || []).map((r: any) => r.user_id).filter(Boolean)));
      const profileMap = new Map<string, { full_name?: string; phone?: string }>();
      const superAdminSet = new Set<string>();

      if (userIds.length > 0) {
        const [{ data: profiles }, { data: saRows }] = await Promise.all([
          supabaseAdmin.from('profiles').select('id, full_name, phone').in('id', userIds),
          supabaseAdmin.from('super_admins').select('user_id').in('user_id', userIds),
        ]);

        (profiles || []).forEach((p: any) => profileMap.set(p.id, p));
        (saRows || []).forEach((s: any) => superAdminSet.add(s.user_id));
      }

      const members = (rows || []).map((r: any) => {
        const prof = profileMap.get(r.user_id);
        return {
          id: r.id,
          tenantId: r.tenant_id,
          tenantName: r.tenants?.name || '',
          tenantSlug: r.tenants?.slug || '',
          userId: r.user_id,
          name: r.display_name || prof?.full_name || r.email?.split('@')[0] || 'Usuário',
          email: r.email || '',
          phone: prof?.phone || '',
          role: r.role || 'profissional',
          permissions: (r.permissions && typeof r.permissions === 'object') ? r.permissions : {},
          professionalId: r.professional_id || null,
          professionalName: r.professionals?.name || null,
          isActive: r.is_active !== false,
          isSuperAdmin: superAdminSet.has(r.user_id),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        };
      });

      return jsonResponse({ success: true, members });
    }

    // =========================================================================
    // ACTION: CREATE
    // =========================================================================
    if (action === 'create') {
      const tenantId = String(body?.tenantId || '').trim();
      const name = String(body?.name || '').trim();
      const email = String(body?.email || '').trim().toLowerCase();
      const password = String(body?.password || '');
      const phone = String(body?.phone || '').trim();
      const rawRole = String(body?.role || 'recepcionista').trim().toLowerCase();
      const permissions =
        body?.permissions && typeof body.permissions === 'object' ? body.permissions : {};
      const professionalId = body?.professionalId ? String(body.professionalId).trim() : null;

      if (!tenantId || !name || !email) {
        return jsonResponse(
          { success: false, error: 'Informe empresa, nome e e-mail do usuário.' },
          400
        );
      }

      if (password.length < 6) {
        return jsonResponse(
          { success: false, error: 'A senha inicial deve ter pelo menos 6 caracteres.' },
          400
        );
      }

      if (!VALID_ROLES.has(rawRole)) {
        return jsonResponse({ success: false, error: 'Perfil/papel inválido.' }, 400);
      }

      if (!isSuperAdmin && rawRole === 'owner') {
        return jsonResponse(
          { success: false, error: 'Apenas o Super Admin pode criar novos proprietários (owner).' },
          403
        );
      }

      const allowed = await assertCanManageTenant(tenantId);
      if (!allowed) {
        return jsonResponse(
          { success: false, error: 'Você não tem permissão para criar usuários nesta empresa.' },
          403
        );
      }

      // Check if user already exists in Auth by listing users matching email
      let targetUserId: string | null = null;
      const { data: existingList } = await supabaseAdmin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const existingAuthUser = (existingList?.users || []).find(
        (u: any) => (u.email || '').toLowerCase() === email
      );

      if (existingAuthUser) {
        // Check if already linked to this tenant
        const { data: existingMembership } = await supabaseAdmin
          .from('tenant_members')
          .select('id')
          .eq('tenant_id', tenantId)
          .eq('user_id', existingAuthUser.id)
          .maybeSingle();

        if (existingMembership) {
          return jsonResponse(
            { success: false, error: 'Este e-mail já está cadastrado na equipe desta empresa.' },
            409
          );
        }

        targetUserId = existingAuthUser.id;
      } else {
        const { data: createdAuth, error: createAuthErr } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: {
              full_name: name,
              phone,
              account_type: rawRole === 'owner' ? 'empresa' : 'funcionario',
            },
          });

        if (createAuthErr || !createdAuth?.user) {
          return jsonResponse(
            {
              success: false,
              error: createAuthErr?.message || 'Não foi possível criar a conta do usuário.',
            },
            400
          );
        }

        targetUserId = createdAuth.user.id;
      }

      // Upsert profile
      await supabaseAdmin.from('profiles').upsert(
        {
          id: targetUserId,
          full_name: name,
          phone: phone || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      // Insert tenant membership
      const { data: insertedMember, error: insertErr } = await supabaseAdmin
        .from('tenant_members')
        .insert({
          tenant_id: tenantId,
          user_id: targetUserId,
          role: rawRole,
          permissions,
          professional_id: professionalId || null,
          is_active: true,
          display_name: name,
          email,
        })
        .select(
          'id, tenant_id, user_id, role, permissions, professional_id, is_active, display_name, email, created_at, updated_at, tenants(id, name, slug), professionals(id, name)'
        )
        .single();

      if (insertErr || !insertedMember) {
        return jsonResponse(
          {
            success: false,
            error: insertErr?.message || 'Erro ao vincular usuário à empresa.',
          },
          500
        );
      }

      await writeAuditLog(supabaseAdmin, {
        actorUserId: caller.id,
        actorEmail: caller.email,
        tenantId,
        action: 'CREATE_TEAM_USER',
        entityType: 'tenant_member',
        entityId: insertedMember.id,
        details: { email, role: rawRole, name, bySuperAdmin: isSuperAdmin },
      });

      return jsonResponse({
        success: true,
        member: {
          id: insertedMember.id,
          tenantId: insertedMember.tenant_id,
          tenantName: (insertedMember as any).tenants?.name || '',
          tenantSlug: (insertedMember as any).tenants?.slug || '',
          userId: insertedMember.user_id,
          name: insertedMember.display_name || name,
          email: insertedMember.email || email,
          phone,
          role: insertedMember.role,
          permissions: insertedMember.permissions || {},
          professionalId: insertedMember.professional_id || null,
          professionalName: (insertedMember as any).professionals?.name || null,
          isActive: insertedMember.is_active !== false,
          isSuperAdmin: false,
          createdAt: insertedMember.created_at,
          updatedAt: insertedMember.updated_at,
        },
      });
    }

    // =========================================================================
    // ACTION: UPDATE
    // =========================================================================
    if (action === 'update') {
      const memberId = String(body?.memberId || '').trim();
      if (!memberId) {
        return jsonResponse({ success: false, error: 'ID do membro não informado.' }, 400);
      }

      const { data: targetMember, error: findErr } = await supabaseAdmin
        .from('tenant_members')
        .select('id, tenant_id, user_id, role, is_active, display_name, email')
        .eq('id', memberId)
        .maybeSingle();

      if (findErr || !targetMember) {
        return jsonResponse({ success: false, error: 'Usuário não encontrado.' }, 404);
      }

      const allowed = await assertCanManageTenant(targetMember.tenant_id);
      if (!allowed) {
        return jsonResponse({ success: false, error: 'Sem permissão para editar este usuário.' }, 403);
      }

      if (!isSuperAdmin && targetMember.role === 'owner') {
        return jsonResponse(
          { success: false, error: 'Não é possível alterar os dados de acesso de um proprietário.' },
          403
        );
      }

      const updatePayload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      if (typeof body?.name === 'string' && body.name.trim()) {
        updatePayload.display_name = body.name.trim();
      }
      if (typeof body?.role === 'string' && body.role.trim()) {
        const nextRole = body.role.trim().toLowerCase();
        if (!VALID_ROLES.has(nextRole)) {
          return jsonResponse({ success: false, error: 'Perfil inválido.' }, 400);
        }
        if (!isSuperAdmin && nextRole === 'owner') {
          return jsonResponse(
            { success: false, error: 'Apenas o Super Admin pode atribuir o papel de proprietário.' },
            403
          );
        }
        updatePayload.role = nextRole;
      }
      if (body?.permissions && typeof body.permissions === 'object') {
        updatePayload.permissions = body.permissions;
      }
      if (body?.professionalId !== undefined) {
        updatePayload.professional_id = body.professionalId ? String(body.professionalId).trim() : null;
      }
      if (typeof body?.isActive === 'boolean') {
        if (targetMember.user_id === caller.id && !body.isActive) {
          return jsonResponse(
            { success: false, error: 'Você não pode desativar o seu próprio acesso.' },
            400
          );
        }
        updatePayload.is_active = body.isActive;
      }
      if (isSuperAdmin && typeof body?.tenantId === 'string' && body.tenantId.trim()) {
        updatePayload.tenant_id = body.tenantId.trim();
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('tenant_members')
        .update(updatePayload)
        .eq('id', memberId)
        .select(
          'id, tenant_id, user_id, role, permissions, professional_id, is_active, display_name, email, created_at, updated_at, tenants(id, name, slug), professionals(id, name)'
        )
        .single();

      if (updErr || !updated) {
        return jsonResponse(
          { success: false, error: updErr?.message || 'Erro ao atualizar usuário.' },
          500
        );
      }

      if (updatePayload.display_name || typeof body?.phone === 'string') {
        await supabaseAdmin
          .from('profiles')
          .upsert(
            {
              id: targetMember.user_id,
              ...(updatePayload.display_name ? { full_name: updatePayload.display_name } : {}),
              ...(typeof body?.phone === 'string' ? { phone: body.phone.trim() || null } : {}),
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' }
          );
      }

      await writeAuditLog(supabaseAdmin, {
        actorUserId: caller.id,
        actorEmail: caller.email,
        tenantId: updated.tenant_id,
        action: 'UPDATE_TEAM_USER',
        entityType: 'tenant_member',
        entityId: memberId,
        details: {
          email: targetMember.email,
          changes: updatePayload,
          bySuperAdmin: isSuperAdmin,
        },
      });

      return jsonResponse({
        success: true,
        member: {
          id: updated.id,
          tenantId: updated.tenant_id,
          tenantName: (updated as any).tenants?.name || '',
          tenantSlug: (updated as any).tenants?.slug || '',
          userId: updated.user_id,
          name: updated.display_name || updated.email?.split('@')[0] || 'Usuário',
          email: updated.email || '',
          phone: typeof body?.phone === 'string' ? body.phone.trim() : '',
          role: updated.role,
          permissions: updated.permissions || {},
          professionalId: updated.professional_id || null,
          professionalName: (updated as any).professionals?.name || null,
          isActive: updated.is_active !== false,
          createdAt: updated.created_at,
          updatedAt: updated.updated_at,
        },
      });
    }

    // =========================================================================
    // ACTION: RESET_PASSWORD
    // =========================================================================
    if (action === 'reset_password') {
      const memberId = String(body?.memberId || '').trim();
      const newPassword = String(body?.newPassword || '');

      if (!memberId || newPassword.length < 6) {
        return jsonResponse(
          { success: false, error: 'Informe o usuário e uma nova senha com pelo menos 6 caracteres.' },
          400
        );
      }

      const { data: targetMember } = await supabaseAdmin
        .from('tenant_members')
        .select('id, tenant_id, user_id, role, email')
        .eq('id', memberId)
        .maybeSingle();

      if (!targetMember) {
        return jsonResponse({ success: false, error: 'Usuário não encontrado.' }, 404);
      }

      const allowed = await assertCanManageTenant(targetMember.tenant_id);
      if (!allowed || (!isSuperAdmin && targetMember.role === 'owner')) {
        return jsonResponse(
          { success: false, error: 'Sem permissão para redefinir a senha deste usuário.' },
          403
        );
      }

      const { error: pwdErr } = await supabaseAdmin.auth.admin.updateUserById(
        targetMember.user_id,
        { password: newPassword }
      );

      if (pwdErr) {
        return jsonResponse(
          { success: false, error: pwdErr.message || 'Erro ao redefinir senha.' },
          500
        );
      }

      await writeAuditLog(supabaseAdmin, {
        actorUserId: caller.id,
        actorEmail: caller.email,
        tenantId: targetMember.tenant_id,
        action: 'RESET_TEAM_USER_PASSWORD',
        entityType: 'tenant_member',
        entityId: memberId,
        details: { email: targetMember.email, bySuperAdmin: isSuperAdmin },
      });

      return jsonResponse({ success: true, message: 'Senha redefinida com sucesso!' });
    }

    // =========================================================================
    // ACTION: DELETE
    // =========================================================================
    if (action === 'delete') {
      const memberId = String(body?.memberId || '').trim();
      const deleteAuthIfOrphan = body?.deleteAuthIfOrphan !== false;

      if (!memberId) {
        return jsonResponse({ success: false, error: 'ID do membro não informado.' }, 400);
      }

      const { data: targetMember } = await supabaseAdmin
        .from('tenant_members')
        .select('id, tenant_id, user_id, role, email')
        .eq('id', memberId)
        .maybeSingle();

      if (!targetMember) {
        return jsonResponse({ success: false, error: 'Usuário não encontrado.' }, 404);
      }

      if (targetMember.user_id === caller.id) {
        return jsonResponse(
          { success: false, error: 'Você não pode remover o seu próprio acesso.' },
          400
        );
      }

      const allowed = await assertCanManageTenant(targetMember.tenant_id);
      if (!allowed || (!isSuperAdmin && targetMember.role === 'owner')) {
        return jsonResponse(
          { success: false, error: 'Sem permissão para remover este usuário.' },
          403
        );
      }

      const { error: delErr } = await supabaseAdmin
        .from('tenant_members')
        .delete()
        .eq('id', memberId);

      if (delErr) {
        return jsonResponse(
          { success: false, error: delErr.message || 'Erro ao remover usuário.' },
          500
        );
      }

      if (deleteAuthIfOrphan) {
        const [{ count: remainingCount }, { data: targetSa }] = await Promise.all([
          supabaseAdmin
            .from('tenant_members')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', targetMember.user_id),
          supabaseAdmin
            .from('super_admins')
            .select('user_id')
            .eq('user_id', targetMember.user_id)
            .maybeSingle(),
        ]);

        if ((remainingCount || 0) === 0 && !targetSa) {
          await supabaseAdmin.auth.admin.deleteUser(targetMember.user_id).catch(() => {});
        }
      }

      await writeAuditLog(supabaseAdmin, {
        actorUserId: caller.id,
        actorEmail: caller.email,
        tenantId: targetMember.tenant_id,
        action: 'DELETE_TEAM_USER',
        entityType: 'tenant_member',
        entityId: memberId,
        details: { email: targetMember.email, bySuperAdmin: isSuperAdmin },
      });

      return jsonResponse({ success: true, message: 'Usuário removido com sucesso.' });
    }

    return jsonResponse({ success: false, error: `Ação desconhecida: ${action}` }, 400);
  } catch (err: any) {
    console.error('[manage-team-users] Erro:', err);
    return jsonResponse(
      { success: false, error: err?.message || 'Erro interno ao gerenciar usuários.' },
      500
    );
  }
});
