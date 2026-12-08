import { supabase } from '../lib/supabase';
import { TeamMemberRecord, TeamMemberRole, TeamPermissions } from '../types';

async function invokeManageTeamUsers<T = any>(payload: Record<string, unknown>): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;

  if (!accessToken) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }

  const supabaseUrl = ((import.meta as any).env?.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const anonKey = ((import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl) {
    throw new Error('VITE_SUPABASE_URL não configurada no ambiente.');
  }

  const res = await fetch(`${supabaseUrl}/functions/v1/manage-team-users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...(anonKey ? { apikey: anonKey } : {}),
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.error || `Falha na operação de usuários (HTTP ${res.status}).`);
  }

  return data as T;
}

export async function listTeamUsersFromSupabase(params: {
  tenantId?: string;
  scope?: 'tenant' | 'all';
}): Promise<TeamMemberRecord[]> {
  const data = await invokeManageTeamUsers<{ success: boolean; members: TeamMemberRecord[] }>({
    action: 'list',
    tenantId: params.tenantId,
    scope: params.scope,
  });
  return data.members || [];
}

export async function createTeamUserInSupabase(params: {
  tenantId: string;
  name: string;
  email: string;
  password: string;
  phone?: string;
  role: TeamMemberRole;
  permissions: TeamPermissions;
  professionalId?: string | null;
}): Promise<TeamMemberRecord> {
  const data = await invokeManageTeamUsers<{ success: boolean; member: TeamMemberRecord }>({
    action: 'create',
    ...params,
  });
  return data.member;
}

export async function updateTeamUserInSupabase(params: {
  memberId: string;
  name?: string;
  phone?: string;
  role?: TeamMemberRole;
  permissions?: TeamPermissions;
  professionalId?: string | null;
  isActive?: boolean;
  tenantId?: string;
}): Promise<TeamMemberRecord> {
  const data = await invokeManageTeamUsers<{ success: boolean; member: TeamMemberRecord }>({
    action: 'update',
    ...params,
  });
  return data.member;
}

export async function resetTeamUserPasswordInSupabase(params: {
  memberId: string;
  newPassword: string;
}): Promise<void> {
  await invokeManageTeamUsers({
    action: 'reset_password',
    ...params,
  });
}

export async function deleteTeamUserInSupabase(params: {
  memberId: string;
  deleteAuthIfOrphan?: boolean;
}): Promise<void> {
  await invokeManageTeamUsers({
    action: 'delete',
    ...params,
  });
}
