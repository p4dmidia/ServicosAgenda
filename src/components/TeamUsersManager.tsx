import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Professional,
  ScreenType,
  TeamMemberRecord,
  TeamMemberRole,
  TeamPermissions,
  Tenant,
} from '../types';
import {
  listTeamUsersFromSupabase,
  createTeamUserInSupabase,
  updateTeamUserInSupabase,
  resetTeamUserPasswordInSupabase,
  deleteTeamUserInSupabase,
} from '../services/teamUserService';
import { fetchProfessionalsFromSupabase } from '../services/catalogService';
import {
  ALL_MANAGEABLE_SCREENS,
  ManageableScreenMeta,
  ROLE_BADGE_CLASSES,
  ROLE_LABELS,
  ROLE_PRESET_PERMISSIONS,
  getRoleLabel,
} from '../utils/permissions';

interface TeamUsersManagerProps {
  mode: 'tenant' | 'super-admin';
  tenantId?: string;
  tenantName?: string;
  tenants?: Tenant[];
  theme?: 'light' | 'dark';
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const TeamUsersManager: React.FC<TeamUsersManagerProps> = ({
  mode,
  tenantId,
  tenantName,
  tenants = [],
  theme = 'light',
  onNotify,
}) => {
  const isDark = theme === 'dark';
  const isSuperAdminMode = mode === 'super-admin';

  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [filterTenantId, setFilterTenantId] = useState<string>('todos');
  const [filterRole, setFilterRole] = useState<string>('todos');
  const [filterStatus, setFilterStatus] = useState<'todos' | 'ativos' | 'inativos'>('todos');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Create / Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMemberRecord | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formTenantId, setFormTenantId] = useState<string>(tenantId || tenants[0]?.id || '');
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<TeamMemberRole>('recepcionista');
  const [formAllowedScreens, setFormAllowedScreens] = useState<ScreenType[]>(
    ROLE_PRESET_PERMISSIONS.recepcionista.allowedScreens
  );
  const [formOnlyOwnAgenda, setFormOnlyOwnAgenda] = useState(false);
  const [formProfessionalId, setFormProfessionalId] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<TeamMemberRecord | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [isResettingPwd, setIsResettingPwd] = useState(false);

  const loadMembers = useCallback(async () => {
    if (!isSuperAdminMode && !tenantId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await listTeamUsersFromSupabase({
        tenantId: isSuperAdminMode ? undefined : tenantId,
        scope: isSuperAdminMode ? 'all' : 'tenant',
      });
      setMembers(list);
    } catch (err: any) {
      setLoadError(err?.message || 'Erro ao carregar usuários.');
    } finally {
      setIsLoading(false);
    }
  }, [isSuperAdminMode, tenantId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  // Load professionals for the currently selected tenant in the modal
  useEffect(() => {
    const targetTid = isSuperAdminMode ? formTenantId : tenantId;
    if (!targetTid) {
      setProfessionals([]);
      return;
    }
    fetchProfessionalsFromSupabase(targetTid)
      .then((profs) => setProfessionals(profs || []))
      .catch(() => setProfessionals([]));
  }, [isSuperAdminMode, formTenantId, tenantId]);

  const applyRolePreset = (nextRole: TeamMemberRole) => {
    setFormRole(nextRole);
    const preset = ROLE_PRESET_PERMISSIONS[nextRole];
    if (preset) {
      setFormAllowedScreens([...preset.allowedScreens]);
      setFormOnlyOwnAgenda(preset.onlyOwnAgenda);
    }
  };

  const openCreateModal = () => {
    setEditingMember(null);
    setFormTenantId(tenantId || tenants[0]?.id || '');
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormPassword(generateStrongPassword());
    applyRolePreset('recepcionista');
    setFormProfessionalId('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (member: TeamMemberRecord) => {
    setEditingMember(member);
    setFormTenantId(member.tenantId);
    setFormName(member.name);
    setFormEmail(member.email);
    setFormPhone(member.phone || '');
    setFormPassword('');
    const roleKey = (
      ['owner', 'gerente', 'recepcionista', 'profissional', 'financeiro', 'personalizado'].includes(
        member.role
      )
        ? member.role
        : 'personalizado'
    ) as TeamMemberRole;
    setFormRole(roleKey);
    const preset = ROLE_PRESET_PERMISSIONS[roleKey];
    const screens =
      Array.isArray(member.permissions?.allowedScreens) && member.permissions.allowedScreens.length > 0
        ? member.permissions.allowedScreens
        : preset.allowedScreens;
    setFormAllowedScreens([...screens]);
    setFormOnlyOwnAgenda(Boolean(member.permissions?.onlyOwnAgenda));
    setFormProfessionalId(member.professionalId || '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const toggleScreen = (screenId: ScreenType) => {
    setFormAllowedScreens((prev) =>
      prev.includes(screenId) ? prev.filter((s) => s !== screenId) : [...prev, screenId]
    );
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const targetTid = isSuperAdminMode ? formTenantId : tenantId || '';
    if (!targetTid) {
      setFormError('Selecione a empresa do usuário.');
      return;
    }
    if (!formName.trim()) {
      setFormError('Informe o nome do usuário.');
      return;
    }
    if (!editingMember && !formEmail.trim()) {
      setFormError('Informe o e-mail de acesso.');
      return;
    }
    if (!editingMember && formPassword.length < 6) {
      setFormError('A senha inicial deve ter no mínimo 6 caracteres.');
      return;
    }
    if (formRole !== 'owner' && formAllowedScreens.length === 0) {
      setFormError('Selecione pelo menos 1 tela liberada para este funcionário.');
      return;
    }

    const permissions: TeamPermissions =
      formRole === 'owner'
        ? ROLE_PRESET_PERMISSIONS.owner
        : {
            allowedScreens: formAllowedScreens,
            onlyOwnAgenda: formOnlyOwnAgenda,
            canEditAppointments: formAllowedScreens.includes('agenda'),
            canDeleteAppointments: formRole === 'gerente',
            canViewFinancialValues:
              formAllowedScreens.includes('financeiro') || formAllowedScreens.includes('relatorios'),
            canManageTeam: false,
          };

    setIsSubmitting(true);
    try {
      if (editingMember) {
        const updated = await updateTeamUserInSupabase({
          memberId: editingMember.id,
          name: formName.trim(),
          phone: formPhone.trim(),
          role: formRole,
          permissions,
          professionalId: formProfessionalId || null,
          ...(isSuperAdminMode ? { tenantId: targetTid } : {}),
        });
        setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        onNotify(`Permissões de ${updated.name} atualizadas com sucesso!`, 'success');
      } else {
        const created = await createTeamUserInSupabase({
          tenantId: targetTid,
          name: formName.trim(),
          email: formEmail.trim().toLowerCase(),
          password: formPassword,
          phone: formPhone.trim(),
          role: formRole,
          permissions,
          professionalId: formProfessionalId || null,
        });
        setMembers((prev) => [created, ...prev]);
        onNotify(
          `Usuário ${created.name} criado com sucesso! Já pode entrar com o e-mail e senha definidos.`,
          'success'
        );
      }
      setIsFormOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Erro ao salvar usuário.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (member: TeamMemberRecord) => {
    const nextState = !member.isActive;
    try {
      const updated = await updateTeamUserInSupabase({
        memberId: member.id,
        isActive: nextState,
      });
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      onNotify(
        nextState
          ? `Acesso de ${member.name} reativado!`
          : `Acesso de ${member.name} bloqueado imediatamente.`,
        'success'
      );
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao alterar status do usuário.', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetPasswordValue.length < 6) return;
    setIsResettingPwd(true);
    try {
      await resetTeamUserPasswordInSupabase({
        memberId: resetTarget.id,
        newPassword: resetPasswordValue,
      });
      onNotify(`Nova senha definida para ${resetTarget.name}!`, 'success');
      setResetTarget(null);
      setResetPasswordValue('');
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao redefinir senha.', 'error');
    } finally {
      setIsResettingPwd(false);
    }
  };

  const handleDeleteMember = async (member: TeamMemberRecord) => {
    const confirmed = window.confirm(
      `Remover o acesso de "${member.name}" (${member.email})? Esta ação revoga imediatamente o acesso à empresa.`
    );
    if (!confirmed) return;

    try {
      await deleteTeamUserInSupabase({ memberId: member.id });
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      onNotify(`Usuário ${member.name} removido com sucesso.`, 'success');
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao remover usuário.', 'error');
    }
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (isSuperAdminMode && filterTenantId !== 'todos' && m.tenantId !== filterTenantId) {
        return false;
      }
      if (filterRole !== 'todos' && m.role !== filterRole) {
        return false;
      }
      if (filterStatus === 'ativos' && !m.isActive) return false;
      if (filterStatus === 'inativos' && m.isActive) return false;
      if (q) {
        const hay = `${m.name} ${m.email} ${m.tenantName || ''} ${m.role}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [members, search, filterTenantId, filterRole, filterStatus, isSuperAdminMode]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedMembers = filteredMembers.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterTenantId, filterRole, filterStatus, itemsPerPage]);

  const activeCount = members.filter((m) => m.isActive).length;
  const staffCount = members.filter((m) => m.role !== 'owner').length;

  const groupedScreens = useMemo(() => {
    const groups: Record<string, typeof ALL_MANAGEABLE_SCREENS> = {
      Operação: [],
      'Comunicação & CRM': [],
      'Financeiro & Gestão': [],
    };
    ALL_MANAGEABLE_SCREENS.forEach((s) => {
      groups[s.group].push(s);
    });
    return groups;
  }, []);

  const availableRoleOptions: TeamMemberRole[] = isSuperAdminMode
    ? ['owner', 'gerente', 'recepcionista', 'profissional', 'financeiro', 'personalizado']
    : ['gerente', 'recepcionista', 'profissional', 'financeiro', 'personalizado'];

  const cardClass = isDark
    ? 'bg-slate-900 border border-slate-800 rounded-2xl'
    : 'bg-white border border-[#eaedff] rounded-2xl shadow-sm';

  const inputClass = isDark
    ? 'h-10 px-3 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500'
    : 'h-10 px-3 rounded-xl bg-white border border-[#cbd5e1] text-xs text-[#131b2e] placeholder-slate-400 focus:outline-none focus:border-[#7c3aed]';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className={`${cardClass} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h3 className={`font-bold text-base ${isDark ? 'text-white' : 'text-[#131b2e]'}`}>
            {isSuperAdminMode
              ? 'Gestão Global de Usuários (Todas as Empresas)'
              : `Usuários & Permissões — ${tenantName || 'Sua Empresa'}`}
          </h3>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-[#4a4455]'}`}>
            {isSuperAdminMode
              ? 'Gerencie donos e funcionários de todas as empresas, ajuste permissões, redefina senhas ou bloqueie acessos.'
              : 'Crie logins exclusivos para recepcionistas, profissionais e gerentes com acesso limitado apenas às telas que você escolher.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadMembers}
            className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                : 'bg-[#f2f3ff] hover:bg-[#eaedff] text-[#630ed4]'
            }`}
          >
            <span className="material-symbols-outlined text-sm">refresh</span>
            Atualizar
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">person_add</span>
            + Novo Usuário
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={`${cardClass} p-4`}>
          <span className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-[#7b7487]'}`}>
            Total de Usuários
          </span>
          <p className={`text-2xl font-extrabold mt-1 ${isDark ? 'text-white' : 'text-[#131b2e]'}`}>
            {members.length}
          </p>
        </div>
        <div className={`${cardClass} p-4`}>
          <span className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-[#7b7487]'}`}>
            Acessos Ativos
          </span>
          <p className="text-2xl font-extrabold mt-1 text-emerald-500">{activeCount}</p>
        </div>
        <div className={`${cardClass} p-4`}>
          <span className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-[#7b7487]'}`}>
            Funcionários (Acesso Limitado)
          </span>
          <p className="text-2xl font-extrabold mt-1 text-[#7c3aed]">{staffCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className={`${cardClass} p-4 flex flex-wrap items-center gap-3`}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, e-mail ou empresa..."
          className={`${inputClass} flex-1 min-w-[200px]`}
        />

        {isSuperAdminMode && (
          <select
            value={filterTenantId}
            onChange={(e) => setFilterTenantId(e.target.value)}
            className={`${inputClass} min-w-[180px] cursor-pointer`}
          >
            <option value="todos">Todas as Empresas</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          className={`${inputClass} cursor-pointer`}
        >
          <option value="todos">Todos os Perfis</option>
          <option value="owner">Proprietário</option>
          <option value="gerente">Gerente</option>
          <option value="recepcionista">Recepcionista</option>
          <option value="profissional">Profissional</option>
          <option value="financeiro">Financeiro</option>
          <option value="personalizado">Personalizado</option>
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as any)}
          className={`${inputClass} cursor-pointer`}
        >
          <option value="todos">Todos os Status</option>
          <option value="ativos">Ativos</option>
          <option value="inativos">Desativados</option>
        </select>
      </div>

      {/* Table / List */}
      <div className={`${cardClass} overflow-hidden`}>
        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
            <span className="material-symbols-outlined animate-spin text-2xl text-purple-500">
              progress_activity
            </span>
            <span>Carregando usuários...</span>
          </div>
        ) : loadError ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs font-bold text-rose-500">{loadError}</p>
            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Verifique se a migration <code>0019_team_users_and_permissions.sql</code> já foi aplicada no Supabase.
            </p>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <span className="material-symbols-outlined text-3xl text-slate-400">group_off</span>
            <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-[#131b2e]'}`}>
              Nenhum usuário encontrado
            </p>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-[#7b7487]'}`}>
              Clique em <strong>+ Novo Usuário</strong> para cadastrar um funcionário com permissões personalizadas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className={`text-[11px] uppercase tracking-wider border-b ${
                    isDark
                      ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                      : 'bg-[#f8f9ff] border-[#eaedff] text-[#7b7487]'
                  }`}
                >
                  <th className="py-3 px-4 font-bold">Usuário</th>
                  {isSuperAdminMode && <th className="py-3 px-4 font-bold">Empresa</th>}
                  <th className="py-3 px-4 font-bold">Perfil & Acessos</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className={`divide-y text-xs ${isDark ? 'divide-slate-800' : 'divide-[#eaedff]'}`}>
                {paginatedMembers.map((member) => {
                  const isOwner = member.role === 'owner';
                  const canEditThisRow = isSuperAdminMode || !isOwner;
                  const screensCount = isOwner
                    ? ALL_MANAGEABLE_SCREENS.length
                    : member.permissions?.allowedScreens?.length || 0;

                  return (
                    <tr
                      key={member.id}
                      className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-[#f8f9ff]'}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-purple-600/15 text-purple-600 font-bold text-xs flex items-center justify-center shrink-0">
                            {member.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className={`font-bold truncate ${isDark ? 'text-white' : 'text-[#131b2e]'}`}>
                              {member.name}
                              {member.isSuperAdmin && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-600 text-white text-[9px] uppercase">
                                  Super Admin
                                </span>
                              )}
                            </p>
                            <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-[#7b7487]'}`}>
                              {member.email || 'Sem e-mail'}
                            </p>
                          </div>
                        </div>
                      </td>

                      {isSuperAdminMode && (
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-200">{member.tenantName || '—'}</p>
                          <p className="text-[11px] text-slate-500">/{member.tenantSlug}</p>
                        </td>
                      )}

                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`inline-flex w-fit px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              ROLE_BADGE_CLASSES[member.role] || ROLE_BADGE_CLASSES.personalizado
                            }`}
                          >
                            {getRoleLabel(member.role)}
                          </span>
                          <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-[#7b7487]'}`}>
                            {isOwner
                              ? 'Acesso total à empresa'
                              : `${screensCount} tela(s) liberada(s)${
                                  member.permissions?.onlyOwnAgenda ? ' • Somente própria agenda' : ''
                                }`}
                          </span>
                          {member.professionalName && (
                            <span className="text-[10px] text-emerald-600 font-semibold">
                              Vinculado a: {member.professionalName}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            member.isActive
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              member.isActive ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {member.isActive ? 'Ativo' : 'Bloqueado'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {canEditThisRow ? (
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <button
                              type="button"
                              onClick={() => openEditModal(member)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                isDark
                                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                                  : 'bg-[#f2f3ff] hover:bg-[#eaedff] text-[#630ed4]'
                              }`}
                            >
                              Permissões
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(member);
                                setResetPasswordValue(generateStrongPassword());
                              }}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                                isDark
                                  ? 'bg-slate-800 hover:bg-slate-700 text-amber-300'
                                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                              }`}
                              title="Definir nova senha"
                            >
                              Senha
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(member)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                                member.isActive
                                  ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-500'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600'
                              }`}
                            >
                              {member.isActive ? 'Bloquear' : 'Ativar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMember(member)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                              title="Remover usuário"
                            >
                              <span className="material-symbols-outlined text-base">delete</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Proprietário</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Paginação de Usuários */}
            <div
              className={`px-4 py-3 border-t flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${
                isDark
                  ? 'bg-slate-950/50 border-slate-800 text-slate-400'
                  : 'bg-[#f8f9ff] border-[#eaedff] text-[#4a4455]'
              }`}
            >
              <div className="flex items-center gap-3">
                <span>
                  Mostrando{' '}
                  <strong className={isDark ? 'text-white' : 'text-[#131b2e]'}>
                    {(safePage - 1) * itemsPerPage + 1}–{Math.min(safePage * itemsPerPage, filteredMembers.length)}
                  </strong>{' '}
                  de <strong className={isDark ? 'text-white' : 'text-[#131b2e]'}>{filteredMembers.length}</strong> usuários
                </span>
                <select
                  value={itemsPerPage}
                  onChange={(e) => setItemsPerPage(Number(e.target.value))}
                  className={`px-2 py-1 rounded-lg border text-xs cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-slate-200'
                      : 'bg-white border-[#cbd5e1] text-[#131b2e]'
                  }`}
                >
                  <option value={10}>10 / página</option>
                  <option value={25}>25 / página</option>
                  <option value={50}>50 / página</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className={`px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      : 'bg-white border border-[#cbd5e1] hover:bg-slate-50 text-[#131b2e]'
                  }`}
                >
                  Anterior
                </button>
                <span className={`px-2.5 font-bold ${isDark ? 'text-white' : 'text-[#131b2e]'}`}>
                  Página {safePage} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className={`px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      : 'bg-white border border-[#cbd5e1] hover:bg-slate-50 text-[#131b2e]'
                  }`}
                >
                  Próxima
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: CRIAR / EDITAR USUÁRIO E PERMISSÕES */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-[#eaedff] max-h-[92vh] flex flex-col overflow-hidden text-[#131b2e]">
            <div className="p-5 bg-[#f2f3ff] border-b border-[#eaedff] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-[#131b2e]">
                  {editingMember ? `Editar Permissões — ${editingMember.name}` : 'Novo Usuário da Equipe'}
                </h3>
                <p className="text-xs text-[#4a4455]">
                  Defina os dados de acesso e exatamente quais telas este usuário poderá visualizar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white text-slate-500 cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="p-5 space-y-4 overflow-y-auto flex-1">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {formError}
                </div>
              )}

              {isSuperAdminMode && (
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Empresa *</label>
                  <select
                    value={formTenantId}
                    onChange={(e) => setFormTenantId(e.target.value)}
                    required
                    className="w-full h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm bg-white"
                  >
                    <option value="">Selecione a empresa...</option>
                    {tenants.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} (/{t.slug})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex: Maria Recepção"
                    className="w-full h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">WhatsApp / Telefone</label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">E-mail de Login *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingMember)}
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="funcionario@empresa.com"
                    className="w-full h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                {!editingMember && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-[#131b2e]">Senha Inicial *</label>
                      <button
                        type="button"
                        onClick={() => setFormPassword(generateStrongPassword())}
                        className="text-[11px] font-bold text-[#630ed4] hover:underline cursor-pointer"
                      >
                        Gerar senha
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={formPassword}
                        onChange={(e) => setFormPassword(e.target.value)}
                        className="flex-1 h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(formPassword);
                          onNotify('Senha copiada para a área de transferência!', 'success');
                        }}
                        className="px-3 rounded-xl bg-[#f2f3ff] hover:bg-[#eaedff] text-[#630ed4] text-xs font-bold cursor-pointer"
                        title="Copiar senha"
                      >
                        Copiar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Perfil de Acesso *</label>
                  <select
                    value={formRole}
                    onChange={(e) => applyRolePreset(e.target.value as TeamMemberRole)}
                    className="w-full h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm bg-white cursor-pointer"
                  >
                    {availableRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">
                    Vincular a Profissional da Agenda (Opcional)
                  </label>
                  <select
                    value={formProfessionalId}
                    onChange={(e) => setFormProfessionalId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm bg-white cursor-pointer"
                  >
                    <option value="">Sem vínculo específico</option>
                    {professionals.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formRole !== 'owner' && (
                <>
                  {formProfessionalId && (
                    <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formOnlyOwnAgenda}
                        onChange={(e) => setFormOnlyOwnAgenda(e.target.checked)}
                        className="w-4 h-4 accent-[#7c3aed]"
                      />
                      <span className="text-xs font-semibold text-emerald-900">
                        Restringir a Agenda para exibir apenas os horários deste profissional vinculado
                      </span>
                    </label>
                  )}

                  <div className="space-y-3 pt-2 border-t border-[#eaedff]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#131b2e]">
                        Telas Liberadas ({formAllowedScreens.length}/{ALL_MANAGEABLE_SCREENS.length})
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setFormAllowedScreens(ALL_MANAGEABLE_SCREENS.map((s) => s.id))}
                          className="text-[11px] font-semibold text-[#630ed4] hover:underline cursor-pointer"
                        >
                          Marcar todas
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormAllowedScreens(['agenda'])}
                          className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                        >
                          Apenas Agenda
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {(Object.entries(groupedScreens) as [string, ManageableScreenMeta[]][]).map(([groupName, items]) => (
                        <div
                          key={groupName}
                          className="p-3 rounded-xl bg-[#f8f9ff] border border-[#eaedff] space-y-2"
                        >
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#630ed4]">
                            {groupName}
                          </p>
                          <div className="space-y-1.5">
                            {items.map((scr) => (
                              <label
                                key={scr.id}
                                className="flex items-center gap-2 text-xs text-[#131b2e] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={formAllowedScreens.includes(scr.id)}
                                  onChange={() => toggleScreen(scr.id)}
                                  className="w-3.5 h-3.5 accent-[#7c3aed]"
                                />
                                <span>{scr.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Salvando...'
                    : editingMember
                    ? 'Salvar Permissões'
                    : 'Criar Usuário'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REDEFINIR SENHA */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-[#eaedff] overflow-hidden text-[#131b2e]">
            <div className="p-4 bg-[#f2f3ff] border-b border-[#eaedff] flex items-center justify-between">
              <h4 className="font-bold text-sm">Redefinir Senha — {resetTarget.name}</h4>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg hover:bg-white text-slate-500 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="p-5 space-y-4">
              <p className="text-xs text-[#4a4455]">
                Defina uma nova senha de acesso para <strong>{resetTarget.email}</strong>:
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={6}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-xl border border-[#cbd5e1] text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(resetPasswordValue);
                    onNotify('Nova senha copiada!', 'success');
                  }}
                  className="px-3 rounded-xl bg-[#f2f3ff] text-[#630ed4] text-xs font-bold cursor-pointer"
                >
                  Copiar
                </button>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isResettingPwd}
                  className="px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isResettingPwd ? 'Salvando...' : 'Atualizar Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
