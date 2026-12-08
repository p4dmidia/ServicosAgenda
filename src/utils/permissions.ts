import { ScreenType, TeamMemberRole, TeamPermissions } from '../types';

export interface ManageableScreenMeta {
  id: ScreenType;
  label: string;
  group: 'Operação' | 'Comunicação & CRM' | 'Financeiro & Gestão';
}

export const ALL_MANAGEABLE_SCREENS: ManageableScreenMeta[] = [
  { id: 'visao-geral', label: 'Visão Geral (Dashboard)', group: 'Operação' },
  { id: 'agenda', label: 'Agenda', group: 'Operação' },
  { id: 'agendamento-online', label: 'Agendamento Online', group: 'Operação' },
  { id: 'clientes', label: 'Clientes & Prontuário', group: 'Operação' },
  { id: 'profissionais', label: 'Profissionais', group: 'Operação' },
  { id: 'servicos', label: 'Serviços & Preços', group: 'Operação' },
  { id: 'formularios', label: 'Formulários & Anamnese', group: 'Operação' },
  { id: 'whatsapp', label: 'WhatsApp Pro', group: 'Comunicação & CRM' },
  { id: 'agente-ia', label: 'Chatbot WhatsApp', group: 'Comunicação & CRM' },
  { id: 'marketing', label: 'Marketing & Campanhas', group: 'Comunicação & CRM' },
  { id: 'fidelidade', label: 'Fidelidade & Cashback', group: 'Comunicação & CRM' },
  { id: 'clube-de-assinatura', label: 'Clube Assinatura', group: 'Comunicação & CRM' },
  { id: 'afiliados', label: 'Parceiros & Afiliados', group: 'Comunicação & CRM' },
  { id: 'financeiro', label: 'Financeiro', group: 'Financeiro & Gestão' },
  { id: 'pagamentos', label: 'Gateway & Pix', group: 'Financeiro & Gestão' },
  { id: 'estoque', label: 'Estoque & Insumos', group: 'Financeiro & Gestão' },
  { id: 'relatorios', label: 'Relatórios', group: 'Financeiro & Gestão' },
  { id: 'configuracoes', label: 'Configurações da Unidade', group: 'Financeiro & Gestão' },
];

export const ROLE_LABELS: Record<TeamMemberRole, string> = {
  owner: 'Proprietário (Acesso Total)',
  gerente: 'Gerente',
  recepcionista: 'Recepcionista',
  profissional: 'Profissional / Especialista',
  financeiro: 'Financeiro',
  personalizado: 'Personalizado',
};

export const ROLE_BADGE_CLASSES: Record<string, string> = {
  owner: 'bg-purple-100 text-purple-800 border-purple-200',
  gerente: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  recepcionista: 'bg-sky-100 text-sky-800 border-sky-200',
  profissional: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  financeiro: 'bg-amber-100 text-amber-800 border-amber-200',
  personalizado: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const ROLE_PRESET_PERMISSIONS: Record<TeamMemberRole, Required<TeamPermissions>> = {
  owner: {
    allowedScreens: ALL_MANAGEABLE_SCREENS.map((s) => s.id),
    onlyOwnAgenda: false,
    canEditAppointments: true,
    canDeleteAppointments: true,
    canViewFinancialValues: true,
    canManageTeam: true,
  },
  gerente: {
    allowedScreens: [
      'visao-geral',
      'agenda',
      'agendamento-online',
      'clientes',
      'profissionais',
      'servicos',
      'formularios',
      'whatsapp',
      'agente-ia',
      'marketing',
      'fidelidade',
      'clube-de-assinatura',
      'estoque',
      'afiliados',
      'relatorios',
    ],
    onlyOwnAgenda: false,
    canEditAppointments: true,
    canDeleteAppointments: true,
    canViewFinancialValues: true,
    canManageTeam: false,
  },
  recepcionista: {
    allowedScreens: [
      'visao-geral',
      'agenda',
      'agendamento-online',
      'clientes',
      'formularios',
      'whatsapp',
    ],
    onlyOwnAgenda: false,
    canEditAppointments: true,
    canDeleteAppointments: false,
    canViewFinancialValues: false,
    canManageTeam: false,
  },
  profissional: {
    allowedScreens: ['agenda', 'clientes', 'formularios'],
    onlyOwnAgenda: true,
    canEditAppointments: true,
    canDeleteAppointments: false,
    canViewFinancialValues: false,
    canManageTeam: false,
  },
  financeiro: {
    allowedScreens: ['visao-geral', 'financeiro', 'pagamentos', 'relatorios'],
    onlyOwnAgenda: false,
    canEditAppointments: false,
    canDeleteAppointments: false,
    canViewFinancialValues: true,
    canManageTeam: false,
  },
  personalizado: {
    allowedScreens: ['agenda', 'clientes'],
    onlyOwnAgenda: false,
    canEditAppointments: true,
    canDeleteAppointments: false,
    canViewFinancialValues: false,
    canManageTeam: false,
  },
};

export function getRoleLabel(role?: string | null): string {
  if (!role) return 'Proprietário';
  const key = role.toLowerCase() as TeamMemberRole;
  return ROLE_LABELS[key] || role;
}

export function getEffectivePermissions(
  role?: string | null,
  rawPermissions?: TeamPermissions | null,
  isSuperAdmin?: boolean
): Required<TeamPermissions> {
  if (isSuperAdmin || !role || role.toLowerCase() === 'owner') {
    return ROLE_PRESET_PERMISSIONS.owner;
  }

  const normalizedRole = (role.toLowerCase() as TeamMemberRole) in ROLE_PRESET_PERMISSIONS
    ? (role.toLowerCase() as TeamMemberRole)
    : 'personalizado';
  const preset = ROLE_PRESET_PERMISSIONS[normalizedRole];
  const custom = rawPermissions || {};

  const allowedScreens =
    Array.isArray(custom.allowedScreens) && custom.allowedScreens.length > 0
      ? custom.allowedScreens
      : preset.allowedScreens;

  return {
    allowedScreens,
    onlyOwnAgenda: custom.onlyOwnAgenda ?? preset.onlyOwnAgenda,
    canEditAppointments: custom.canEditAppointments ?? preset.canEditAppointments,
    canDeleteAppointments: custom.canDeleteAppointments ?? preset.canDeleteAppointments,
    canViewFinancialValues: custom.canViewFinancialValues ?? preset.canViewFinancialValues,
    canManageTeam: custom.canManageTeam ?? preset.canManageTeam,
  };
}

export function canAccessScreen(
  screen: ScreenType,
  role?: string | null,
  rawPermissions?: TeamPermissions | null,
  isSuperAdmin?: boolean
): boolean {
  if (screen === 'super-admin') {
    return Boolean(isSuperAdmin);
  }
  if (screen === 'ajuda-e-suporte') {
    return true;
  }
  if (isSuperAdmin || !role || role.toLowerCase() === 'owner') {
    return true;
  }
  const effective = getEffectivePermissions(role, rawPermissions, isSuperAdmin);
  return effective.allowedScreens.includes(screen);
}

export function getFirstAllowedScreen(
  role?: string | null,
  rawPermissions?: TeamPermissions | null,
  isSuperAdmin?: boolean
): ScreenType {
  if (isSuperAdmin || !role || role.toLowerCase() === 'owner') {
    return 'visao-geral';
  }
  const effective = getEffectivePermissions(role, rawPermissions, isSuperAdmin);
  return effective.allowedScreens[0] || 'agenda';
}
