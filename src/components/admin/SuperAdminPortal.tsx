import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTenant } from '../../context/TenantContext';
import { Tenant } from '../../types';
import {
  fetchTenantsFromSupabase,
  createTenantInSupabase,
  updateTenantInSupabase,
} from '../../services/tenantService';
import {
  SaasInvoiceItem,
  AuditLogItem,
  fetchSaasInvoicesFromSupabase,
  approveSaasInvoiceInSupabase,
  updateSaasInvoiceStatusInSupabase,
  fetchAuditLogsFromSupabase,
  createAuditLogInSupabase,
} from '../../services/saasBillingService';
import { TeamUsersManager } from '../TeamUsersManager';
import {
  AdminSupportTicket,
  fetchAllSupportTicketsForAdmin,
  updateSupportTicketStatusForAdmin,
  updateTenantBillingInSupabase,
  toggleTenantStatusForAdmin,
  deleteTenantInSupabase,
  fetchGlobalAuditLogsForAdmin,
} from '../../services/superAdminService';

type AdminTab = 'empresas' | 'usuarios' | 'chamados' | 'faturamento' | 'auditoria';

export const SuperAdminPortal: React.FC = () => {
  const { user, signOut } = useAuth();
  const { impersonateTenant, refreshTenants } = useTenant();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AdminTab>('empresas');
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [invoices, setInvoices] = useState<SaasInvoiceItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<AdminSupportTicket[]>([]);
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'todos' | 'Aberto' | 'Em Atendimento' | 'Resolvido'>('todos');
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters & Pagination (Empresas)
  const [tenantSearch, setTenantSearch] = useState('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState<'todos' | 'ativo' | 'suspenso'>('todos');
  const [tenantPage, setTenantPage] = useState(1);
  const [tenantsPerPage, setTenantsPerPage] = useState(10);
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'todos' | 'pending' | 'paid' | 'canceled'>('todos');
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoicesPerPage, setInvoicesPerPage] = useState(10);
  const [ticketPage, setTicketPage] = useState(1);
  const [ticketsPerPage, setTicketsPerPage] = useState(10);
  const [auditPage, setAuditPage] = useState(1);
  const [auditsPerPage, setAuditsPerPage] = useState(10);

  // Plan / Trial Edit Modal
  const [billingTenant, setBillingTenant] = useState<Tenant | null>(null);
  const [billingForm, setBillingForm] = useState({
    plan: 'Pro',
    currentPlan: 'pro' as 'starter' | 'pro' | 'enterprise',
    monthlyFee: 197,
    subscriptionStatus: 'trial' as 'trial' | 'active' | 'past_due' | 'canceled' | 'suspended',
    trialEndsAt: '',
  });
  const [isSavingBilling, setIsSavingBilling] = useState(false);

  // Delete Tenant Styled Confirmation Modal
  const [deletingTenant, setDeletingTenant] = useState<Tenant | null>(null);
  const [isDeletingTenant, setIsDeletingTenant] = useState(false);

  // New Tenant Modal
  const [isNewTenantOpen, setIsNewTenantOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Z-API Provisioning Modal (Modelo B: Super Admin provisiona instância para a empresa)
  const [zapiTenant, setZapiTenant] = useState<Tenant | null>(null);
  const [zapiForm, setZapiForm] = useState({ instanceId: '', token: '', clientToken: '' });
  const [isSavingZapi, setIsSavingZapi] = useState(false);
  const [newTenantForm, setNewTenantForm] = useState({
    name: '',
    type: 'clinica' as Tenant['type'],
    plan: 'Pro' as Tenant['plan'],
    monthlyFee: 89.9,
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    address: '',
  });

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadAllAdminData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [remoteTenants, remoteInvoices, remoteLogs, remoteTickets] = await Promise.all([
        fetchTenantsFromSupabase(),
        fetchSaasInvoicesFromSupabase(),
        fetchGlobalAuditLogsForAdmin(100).catch(() => fetchAuditLogsFromSupabase(100)),
        fetchAllSupportTicketsForAdmin().catch(() => []),
      ]);
      setTenants(remoteTenants);
      setInvoices(remoteInvoices);
      setAuditLogs(remoteLogs);
      setSupportTickets(remoteTickets);
    } catch (err: any) {
      console.error('Erro ao carregar dados do Super Admin:', err);
      showFeedback('error', err?.message || 'Erro ao carregar dados globais do banco de dados.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  const tenantMap = useMemo(() => {
    const map = new Map<string, Tenant>();
    tenants.forEach((t) => map.set(t.id, t));
    return map;
  }, [tenants]);

  // KPIs Empresas
  const activeTenantsCount = tenants.filter((t) => t.status === 'ativo').length;
  const suspendedTenantsCount = tenants.filter((t) => t.status === 'suspenso').length;
  const totalMrr = tenants
    .filter((t) => t.status === 'ativo')
    .reduce((acc, t) => acc + (Number(t.monthlyFee) || 0), 0);

  // KPIs Faturamento
  const pendingInvoices = invoices.filter((i) => i.status === 'pending');
  const paidInvoices = invoices.filter((i) => i.status === 'paid');
  const pendingAmountTotal = pendingInvoices.reduce((acc, i) => acc + i.amount, 0);
  const paidAmountTotal = paidInvoices.reduce((acc, i) => acc + i.amount, 0);

  const filteredTenants = tenants.filter((t) => {
    const q = tenantSearch.trim().toLowerCase();
    const matchesQ =
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      (t.ownerName || '').toLowerCase().includes(q) ||
      (t.ownerEmail || '').toLowerCase().includes(q);
    const matchesStatus = tenantStatusFilter === 'todos' || t.status === tenantStatusFilter;
    return matchesQ && matchesStatus;
  });

  const totalTenantPages = Math.max(1, Math.ceil(filteredTenants.length / tenantsPerPage));
  const safeTenantPage = Math.min(tenantPage, totalTenantPages);
  const paginatedTenants = filteredTenants.slice(
    (safeTenantPage - 1) * tenantsPerPage,
    safeTenantPage * tenantsPerPage
  );

  useEffect(() => {
    setTenantPage(1);
  }, [tenantSearch, tenantStatusFilter, tenantsPerPage]);

  const openTicketsCount = supportTickets.filter((t) => t.status === 'Aberto').length;
  const filteredSupportTickets = supportTickets.filter((t) =>
    ticketStatusFilter === 'todos' ? true : t.status === ticketStatusFilter
  );

  const totalTicketPages = Math.max(1, Math.ceil(filteredSupportTickets.length / ticketsPerPage));
  const safeTicketPage = Math.min(ticketPage, totalTicketPages);
  const paginatedSupportTickets = filteredSupportTickets.slice(
    (safeTicketPage - 1) * ticketsPerPage,
    safeTicketPage * ticketsPerPage
  );

  useEffect(() => {
    setTicketPage(1);
  }, [ticketStatusFilter, ticketsPerPage]);

  const totalAuditPages = Math.max(1, Math.ceil(auditLogs.length / auditsPerPage));
  const safeAuditPage = Math.min(auditPage, totalAuditPages);
  const paginatedAuditLogs = auditLogs.slice(
    (safeAuditPage - 1) * auditsPerPage,
    safeAuditPage * auditsPerPage
  );

  useEffect(() => {
    setAuditPage(1);
  }, [auditsPerPage]);

  const handleOpenBillingModal = (tenant: Tenant) => {
    setBillingTenant(tenant);
    setBillingForm({
      plan: tenant.plan || 'Pro',
      currentPlan: tenant.currentPlan || 'pro',
      monthlyFee: Number(tenant.monthlyFee) || 0,
      subscriptionStatus: tenant.subscriptionStatus || 'trial',
      trialEndsAt: tenant.trialEndsAt ? tenant.trialEndsAt.split('T')[0] : '',
    });
  };

  const handleExtendTrialDays = (days: number) => {
    const base = billingForm.trialEndsAt ? new Date(`${billingForm.trialEndsAt}T23:59:59`) : new Date();
    const startFrom = base.getTime() > Date.now() ? base : new Date();
    const nextDate = new Date(startFrom.getTime() + days * 24 * 60 * 60 * 1000);
    setBillingForm((prev) => ({
      ...prev,
      subscriptionStatus: 'trial',
      trialEndsAt: nextDate.toISOString().split('T')[0],
    }));
  };

  const handleSaveBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingTenant) return;
    setIsSavingBilling(true);
    try {
      const trialIso = billingForm.trialEndsAt
        ? new Date(`${billingForm.trialEndsAt}T23:59:59.000Z`).toISOString()
        : null;

      await updateTenantBillingInSupabase(billingTenant.id, {
        plan: billingForm.plan,
        currentPlan: billingForm.currentPlan,
        monthlyFee: Number(billingForm.monthlyFee) || 0,
        subscriptionStatus: billingForm.subscriptionStatus,
        trialEndsAt: trialIso,
      });

      showFeedback('success', `Plano/Trial de "${billingTenant.name}" atualizado com sucesso!`);
      setBillingTenant(null);
      await loadAllAdminData();
      await refreshTenants();
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao atualizar plano/trial.');
    } finally {
      setIsSavingBilling(false);
    }
  };

  const handleConfirmDeleteTenant = async () => {
    if (!deletingTenant) return;
    setIsDeletingTenant(true);
    try {
      await deleteTenantInSupabase(deletingTenant.id);
      setTenants((prev) => prev.filter((item) => item.id !== deletingTenant.id));
      showFeedback('success', `Empresa "${deletingTenant.name}" excluída definitivamente do banco de dados!`);
      setDeletingTenant(null);
      await loadAllAdminData();
      await refreshTenants();
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao excluir empresa.');
    } finally {
      setIsDeletingTenant(false);
    }
  };

  const handleUpdateTicketStatus = async (
    ticket: AdminSupportTicket,
    status: 'Aberto' | 'Em Atendimento' | 'Resolvido'
  ) => {
    try {
      await updateSupportTicketStatusForAdmin(ticket.id, status);
      setSupportTickets((prev) =>
        prev.map((t) => (t.id === ticket.id ? { ...t, status } : t))
      );
      showFeedback('success', `Chamado "${ticket.subject}" marcado como ${status}.`);
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao atualizar chamado.');
    }
  };

  const filteredInvoices = invoices.filter((i) => {
    if (invoiceStatusFilter === 'todos') return true;
    return i.status === invoiceStatusFilter;
  });

  const totalInvoicePages = Math.max(1, Math.ceil(filteredInvoices.length / invoicesPerPage));
  const safeInvoicePage = Math.min(invoicePage, totalInvoicePages);
  const paginatedInvoices = filteredInvoices.slice(
    (safeInvoicePage - 1) * invoicesPerPage,
    safeInvoicePage * invoicesPerPage
  );

  useEffect(() => {
    setInvoicePage(1);
  }, [invoiceStatusFilter, invoicesPerPage]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenantForm.name.trim() || !newTenantForm.ownerName.trim()) {
      showFeedback('error', 'Informe o nome da empresa e do responsável.');
      return;
    }

    setIsSubmitting(true);
    try {
      const slugBase = newTenantForm.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      const slug = `${slugBase || 'empresa'}-${Math.random().toString(36).slice(2, 6)}`;

      const created = await createTenantInSupabase({
        name: newTenantForm.name.trim(),
        slug,
        type: newTenantForm.type,
        status: 'ativo',
        plan: newTenantForm.plan,
        monthlyFee: Number(newTenantForm.monthlyFee) || 0,
        ownerName: newTenantForm.ownerName.trim(),
        ownerEmail: newTenantForm.ownerEmail.trim(),
        ownerPhone: newTenantForm.ownerPhone.trim(),
        address: newTenantForm.address.trim() || 'Endereço não informado',
        settings: {
          allowSignalBooking: false,
          signalAmount: 0,
          primaryColor: newTenantForm.type === 'barbearia' ? '#b45309' : '#7c3aed',
          reminderHoursBefore: [24, 2],
          segment: newTenantForm.type,
        },
      });

      await createAuditLogInSupabase({
        tenantId: created.id,
        userId: user?.id || null,
        action: 'CREATE_TENANT',
        resource: 'tenants',
        resourceId: created.id,
        details: { name: created.name, slug: created.slug, plan: created.plan },
      });

      setTenants((prev) => [created, ...prev]);
      setIsNewTenantOpen(false);
      setNewTenantForm({
        name: '',
        type: 'clinica',
        plan: 'Pro',
        monthlyFee: 89.9,
        ownerName: '',
        ownerEmail: '',
        ownerPhone: '',
        address: '',
      });
      refreshTenants().catch(() => {});
      showFeedback('success', `Empresa "${created.name}" criada e salva no banco de dados!`);
      fetchAuditLogsFromSupabase(100).then(setAuditLogs).catch(() => {});
    } catch (err: any) {
      showFeedback('error', err?.message || 'Não foi possível criar a empresa no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleTenantStatus = async (tenant: Tenant) => {
    const nextStatus = tenant.status === 'ativo' ? 'suspenso' : 'ativo';
    try {
      await toggleTenantStatusForAdmin(tenant.id, nextStatus);
      setTenants((prev) => prev.map((t) => (t.id === tenant.id ? { ...t, status: nextStatus } : t)));
      showFeedback('success', `Empresa "${tenant.name}" marcada como ${nextStatus}.`);
      fetchGlobalAuditLogsForAdmin(100).then(setAuditLogs).catch(() => {});
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao atualizar status da empresa.');
    }
  };

  const handleImpersonate = (tenantId: string) => {
    impersonateTenant(tenantId);
    navigate('/app');
  };

  const handleOpenZapiModal = (tenant: Tenant) => {
    const s = (tenant.settings || {}) as Record<string, any>;
    setZapiTenant(tenant);
    setZapiForm({
      instanceId: s.zapiInstanceId || '',
      token: s.zapiToken || '',
      clientToken: s.zapiClientToken || '',
    });
  };

  const handleSaveTenantZapi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zapiTenant) return;
    setIsSavingZapi(true);
    try {
      const nextSettings = {
        ...(zapiTenant.settings || {}),
        zapiInstanceId: zapiForm.instanceId.trim(),
        zapiToken: zapiForm.token.trim(),
        zapiClientToken: zapiForm.clientToken.trim(),
      };
      await updateTenantInSupabase(zapiTenant.id, { settings: nextSettings as any });
      setTenants((prev) =>
        prev.map((t) => (t.id === zapiTenant.id ? { ...t, settings: nextSettings as any } : t))
      );
      await createAuditLogInSupabase({
        tenantId: zapiTenant.id,
        userId: user?.id || null,
        action: 'CONFIGURE_TENANT_ZAPI',
        resource: 'tenants',
        resourceId: zapiTenant.id,
        details: {
          tenantName: zapiTenant.name,
          configured: Boolean(zapiForm.instanceId.trim() && zapiForm.token.trim()),
        },
      });
      setZapiTenant(null);
      showFeedback('success', `Instância Z-API salva para "${zapiTenant.name}"! O cliente já pode ler o QR Code no painel.`);
      fetchAuditLogsFromSupabase(100).then(setAuditLogs).catch(() => {});
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao salvar credenciais Z-API da empresa.');
    } finally {
      setIsSavingZapi(false);
    }
  };

  const handleApproveInvoice = async (inv: SaasInvoiceItem) => {
    if (!window.confirm(`Confirmar pagamento de R$ ${inv.amount.toFixed(2)} e ativar o plano ${inv.planName}?`)) {
      return;
    }
    try {
      const updated = await approveSaasInvoiceInSupabase(inv, user?.id);
      setInvoices((prev) => prev.map((item) => (item.id === inv.id ? updated : item)));
      await loadAllAdminData();
      showFeedback('success', `Fatura aprovada e plano ${inv.planName} ativado com sucesso!`);
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao aprovar fatura.');
    }
  };

  const handleUpdateInvoiceStatus = async (inv: SaasInvoiceItem, status: 'canceled' | 'refunded') => {
    const label = status === 'canceled' ? 'cancelar' : 'estornar';
    if (!window.confirm(`Tem certeza que deseja ${label} esta fatura de R$ ${inv.amount.toFixed(2)}?`)) {
      return;
    }
    try {
      const updated = await updateSaasInvoiceStatusInSupabase(inv, status, user?.id);
      setInvoices((prev) => prev.map((item) => (item.id === inv.id ? updated : item)));
      fetchAuditLogsFromSupabase(100).then(setAuditLogs).catch(() => {});
      showFeedback('success', `Fatura atualizada para "${status === 'canceled' ? 'Cancelada' : 'Estornada'}".`);
    } catch (err: any) {
      showFeedback('error', err?.message || 'Erro ao atualizar fatura.');
    }
  };

  return (
    <div className="flex min-h-screen bg-[#0f172a] text-slate-100 font-sans antialiased">
      {/* Super Admin Sidebar */}
      <aside className="w-64 bg-[#1e293b] border-r border-slate-800 flex flex-col justify-between shrink-0">
        <div>
          <div className="h-16 px-6 flex items-center gap-3 border-b border-slate-800">
            <div className="w-9 h-9 rounded-xl bg-purple-600 flex items-center justify-center text-white shadow-lg shadow-purple-500/30">
              <span className="material-symbols-outlined text-[1.25rem]">shield_person</span>
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">Super Admin</h1>
              <span className="text-[0.6875rem] text-purple-400 font-medium tracking-wide uppercase">Controle SaaS</span>
            </div>
          </div>

          <nav className="p-4 space-y-1.5">
            <button
              onClick={() => setActiveTab('empresas')}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === 'empresas'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[1.25rem]">domain</span>
                Empresas
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-black/20">{tenants.length}</span>
            </button>

            <button
              onClick={() => setActiveTab('usuarios')}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === 'usuarios'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[1.25rem]">manage_accounts</span>
                Usuários
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 font-bold">
                Global
              </span>
            </button>

            <button
              onClick={() => setActiveTab('chamados')}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === 'chamados'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[1.25rem]">support_agent</span>
                Chamados
              </span>
              {openTicketsCount > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-rose-500 text-white font-bold">
                  {openTicketsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('faturamento')}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === 'faturamento'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[1.25rem]">payments</span>
                Faturamento
              </span>
              {pendingInvoices.length > 0 && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold">
                  {pendingInvoices.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('auditoria')}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                activeTab === 'auditoria'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[1.25rem]">history_edu</span>
                Auditoria
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-black/20">{auditLogs.length}</span>
            </button>
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div className="truncate">
              <p className="text-xs font-semibold text-white truncate">{user?.email}</p>
              <span className="text-[0.625rem] text-emerald-400 font-medium">Super Administrador</span>
            </div>
          </div>
          <button
            onClick={() => signOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold transition-colors border border-rose-500/20 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[1rem]">logout</span>
            Sair da Plataforma
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-800 px-8 flex items-center justify-between bg-[#1e293b]/50 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 text-sm">Super Admin /</span>
            <span className="text-white text-sm font-semibold capitalize">{activeTab}</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={loadAllAdminData}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <span className={`material-symbols-outlined text-sm ${isLoading ? 'animate-spin' : ''}`}>refresh</span>
              Atualizar Banco
            </button>
            <span className="px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs font-medium">
              Banco Real Conectado
            </span>
          </div>
        </header>

        <main className="flex-1 p-8 max-w-6xl w-full mx-auto space-y-6">
          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              <span className="material-symbols-outlined text-base">
                {feedback.type === 'success' ? 'check_circle' : 'error'}
              </span>
              <span>{feedback.text}</span>
            </div>
          )}

          {/* ABA 1: EMPRESAS */}
          {activeTab === 'empresas' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">Empresas Cadastradas</h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Gestão global em tempo real de inquilinos (tenants) e licenças no Supabase.
                  </p>
                </div>
                <button
                  onClick={() => setIsNewTenantOpen(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-lg shadow-purple-600/20 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">add_business</span>
                  Nova Empresa
                </button>
              </div>

              {/* KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">Total de Empresas</span>
                  <p className="text-2xl font-black text-white mt-1">{tenants.length}</p>
                </div>
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">Ativas</span>
                  <p className="text-2xl font-black text-emerald-400 mt-1">{activeTenantsCount}</p>
                </div>
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">Suspensas</span>
                  <p className="text-2xl font-black text-rose-400 mt-1">{suspendedTenantsCount}</p>
                </div>
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">MRR Ativo</span>
                  <p className="text-2xl font-black text-purple-400 mt-1">
                    R$ {totalMrr.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </p>
                </div>
              </div>

              {/* Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={tenantSearch}
                  onChange={(e) => setTenantSearch(e.target.value)}
                  placeholder="Buscar empresa, slug, responsável ou e-mail..."
                  className="flex-1 h-10 px-4 rounded-xl bg-[#1e293b] border border-slate-700 text-xs text-white placeholder:text-slate-500 outline-none focus:border-purple-500"
                />
                <div className="flex gap-2">
                  {(['todos', 'ativo', 'suspenso'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setTenantStatusFilter(st)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold capitalize cursor-pointer ${
                        tenantStatusFilter === st
                          ? 'bg-purple-600 text-white'
                          : 'bg-[#1e293b] border border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Table */}
              <div className="bg-[#1e293b] rounded-2xl border border-slate-800 overflow-hidden">
                {isLoading ? (
                  <div className="py-12 text-center text-slate-400 text-sm">Carregando empresas do banco...</div>
                ) : filteredTenants.length === 0 ? (
                  <div className="py-12 text-center text-slate-500 text-sm">
                    Nenhuma empresa encontrada com os filtros aplicados.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800">
                          <th className="py-3 px-4">Empresa / Slug</th>
                          <th className="py-3 px-4">Responsável</th>
                          <th className="py-3 px-4">Plano / Mensalidade</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {paginatedTenants.map((t) => (
                          <tr key={t.id} className="hover:bg-slate-800/40">
                            <td className="py-3.5 px-4">
                              <p className="font-bold text-white">{t.name}</p>
                              <p className="text-[11px] font-mono text-slate-400">/{t.slug} &bull; {t.type}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-slate-200">{t.ownerName || '—'}</p>
                              <p className="text-[11px] text-slate-400">{t.ownerEmail || t.ownerPhone || '—'}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-bold text-purple-300">{t.plan}</span>
                              <p className="text-[11px] text-slate-400">
                                R$ {(Number(t.monthlyFee) || 0).toFixed(2)}/mês
                                {t.subscriptionStatus === 'trial' && t.trialEndsAt && (
                                  <span className="ml-1.5 text-amber-300">
                                    • Trial até {new Date(t.trialEndsAt).toLocaleDateString('pt-BR')}
                                  </span>
                                )}
                              </p>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  t.status === 'ativo'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                                <button
                                  onClick={() => handleOpenBillingModal(t)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-600 text-indigo-200 hover:text-white font-semibold transition-colors cursor-pointer"
                                  title="Editar plano, mensalidade ou estender trial"
                                >
                                  Plano / Trial
                                </button>
                                <button
                                  onClick={() => handleOpenZapiModal(t)}
                                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                                    (t.settings as any)?.zapiInstanceId && (t.settings as any)?.zapiToken
                                      ? 'bg-emerald-500/20 hover:bg-emerald-600 text-emerald-300 hover:text-white'
                                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                                  }`}
                                  title="Provisionar instância Z-API para esta empresa"
                                >
                                  {(t.settings as any)?.zapiInstanceId ? 'Z-API Ativa' : 'Config. Z-API'}
                                </button>
                                <button
                                  onClick={() => handleImpersonate(t.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600 text-purple-300 hover:text-white font-semibold transition-colors cursor-pointer"
                                >
                                  Acessar Painel
                                </button>
                                <button
                                  onClick={() => handleToggleTenantStatus(t)}
                                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                                    t.status === 'ativo'
                                      ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300'
                                      : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300'
                                  }`}
                                >
                                  {t.status === 'ativo' ? 'Suspender' : 'Reativar'}
                                </button>
                                <button
                                  onClick={() => setDeletingTenant(t)}
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 transition-colors cursor-pointer"
                                  title="Excluir empresa"
                                >
                                  <span className="material-symbols-outlined text-base">delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Paginação da tabela de Empresas */}
                    <div className="px-4 py-3 bg-slate-900/50 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
                      <div className="flex items-center gap-3">
                        <span>
                          Mostrando{' '}
                          <strong className="text-white">
                            {(safeTenantPage - 1) * tenantsPerPage + 1}–
                            {Math.min(safeTenantPage * tenantsPerPage, filteredTenants.length)}
                          </strong>{' '}
                          de <strong className="text-white">{filteredTenants.length}</strong> empresas
                        </span>
                        <select
                          value={tenantsPerPage}
                          onChange={(e) => setTenantsPerPage(Number(e.target.value))}
                          className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer"
                        >
                          <option value={10}>10 / página</option>
                          <option value={25}>25 / página</option>
                          <option value={50}>50 / página</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeTenantPage <= 1}
                          onClick={() => setTenantPage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Anterior
                        </button>
                        <span className="px-2.5 font-bold text-white">
                          Página {safeTenantPage} de {totalTenantPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeTenantPage >= totalTenantPages}
                          onClick={() => setTenantPage((p) => Math.min(totalTenantPages, p + 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Próxima
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA 2: FATURAMENTO & ASSINATURAS SAAS */}
          {activeTab === 'faturamento' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Faturamento & Assinaturas SaaS</h2>
                <p className="text-sm text-slate-400 mt-1">
                  Aprove faturas pendentes geradas pelas empresas para ativar automaticamente o plano e a validade.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">Faturas Pendentes</span>
                  <p className="text-2xl font-black text-amber-400 mt-1">
                    {pendingInvoices.length} (R$ {pendingAmountTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})
                  </p>
                </div>
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">Receita Confirmada</span>
                  <p className="text-2xl font-black text-emerald-400 mt-1">
                    R$ {paidAmountTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </p>
                </div>
                <div className="bg-[#1e293b] border border-slate-800 rounded-2xl p-4">
                  <span className="text-xs text-slate-400">Total de Faturas</span>
                  <p className="text-2xl font-black text-white mt-1">{invoices.length}</p>
                </div>
              </div>

              <div className="flex gap-2">
                {(['todos', 'pending', 'paid', 'canceled'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setInvoiceStatusFilter(st)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      invoiceStatusFilter === st
                        ? 'bg-purple-600 text-white'
                        : 'bg-[#1e293b] border border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {st === 'todos' ? 'Todas' : st === 'pending' ? 'Pendentes' : st === 'paid' ? 'Pagas' : 'Canceladas'}
                  </button>
                ))}
              </div>

              <div className="bg-[#1e293b] rounded-2xl border border-slate-800 overflow-hidden">
                {isLoading ? (
                  <div className="py-12 text-center text-slate-400 text-sm">Carregando faturas...</div>
                ) : filteredInvoices.length === 0 ? (
                  <div className="py-12 text-center text-slate-500 text-sm">
                    Nenhuma fatura SaaS registrada ainda.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800">
                          <th className="py-3 px-4">Empresa</th>
                          <th className="py-3 px-4">Plano / Ciclo</th>
                          <th className="py-3 px-4">Valor</th>
                          <th className="py-3 px-4">Data</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {paginatedInvoices.map((inv) => {
                          const tenant = tenantMap.get(inv.tenantId);
                          return (
                            <tr key={inv.id} className="hover:bg-slate-800/40">
                              <td className="py-3.5 px-4">
                                <p className="font-bold text-white">{tenant?.name || inv.tenantId.slice(0, 8)}</p>
                                <p className="text-[11px] font-mono text-slate-400">{inv.externalReference || inv.id.slice(0, 8)}</p>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="font-semibold text-purple-300">{inv.planName}</span>
                                <span className="text-slate-400 ml-1">({inv.billingCycle === 'yearly' ? 'Anual' : 'Mensal'})</span>
                              </td>
                              <td className="py-3.5 px-4 font-bold text-white">
                                R$ {inv.amount.toFixed(2)}
                              </td>
                              <td className="py-3.5 px-4 text-slate-400">
                                {new Date(inv.createdAt).toLocaleString('pt-BR')}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    inv.status === 'paid'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : inv.status === 'pending'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex items-center gap-2">
                                  {inv.status === 'pending' && (
                                    <>
                                      <button
                                        onClick={() => handleApproveInvoice(inv)}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                      >
                                        Aprovar & Ativar
                                      </button>
                                      <button
                                        onClick={() => handleUpdateInvoiceStatus(inv, 'canceled')}
                                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-semibold cursor-pointer"
                                      >
                                        Cancelar
                                      </button>
                                    </>
                                  )}
                                  {inv.status === 'paid' && (
                                    <button
                                      onClick={() => handleUpdateInvoiceStatus(inv, 'refunded')}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-semibold cursor-pointer"
                                    >
                                      Estornar
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>

                    {/* Paginação de Faturamento */}
                    <div className="px-4 py-3 bg-slate-900/50 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
                      <div className="flex items-center gap-3">
                        <span>
                          Mostrando{' '}
                          <strong className="text-white">
                            {(safeInvoicePage - 1) * invoicesPerPage + 1}–
                            {Math.min(safeInvoicePage * invoicesPerPage, filteredInvoices.length)}
                          </strong>{' '}
                          de <strong className="text-white">{filteredInvoices.length}</strong> faturas
                        </span>
                        <select
                          value={invoicesPerPage}
                          onChange={(e) => setInvoicesPerPage(Number(e.target.value))}
                          className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer"
                        >
                          <option value={10}>10 / página</option>
                          <option value={25}>25 / página</option>
                          <option value={50}>50 / página</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeInvoicePage <= 1}
                          onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Anterior
                        </button>
                        <span className="px-2.5 font-bold text-white">
                          Página {safeInvoicePage} de {totalInvoicePages}
                        </span>
                        <button
                          type="button"
                          disabled={safeInvoicePage >= totalInvoicePages}
                          onClick={() => setInvoicePage((p) => Math.min(totalInvoicePages, p + 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Próxima
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA 2: GESTÃO GLOBAL DE USUÁRIOS */}
          {activeTab === 'usuarios' && (
            <TeamUsersManager
              mode="super-admin"
              tenants={tenants}
              theme="dark"
              onNotify={(msg, type) => showFeedback(type || 'success', msg)}
            />
          )}

          {/* ABA: CHAMADOS / SUPORTE GLOBAL */}
          {activeTab === 'chamados' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white">Chamados & Suporte Global</h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Todos os chamados abertos pelas empresas na tela de Ajuda e Suporte.
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {(['todos', 'Aberto', 'Em Atendimento', 'Resolvido'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setTicketStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        ticketStatusFilter === st
                          ? 'bg-purple-600 text-white'
                          : 'bg-[#1e293b] border border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {st === 'todos' ? 'Todos' : st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#1e293b] rounded-2xl border border-slate-800 overflow-hidden">
                {filteredSupportTickets.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 text-sm">
                    Nenhum chamado encontrado com este filtro.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {paginatedSupportTickets.map((ticket) => {
                      const tInfo = tenantMap.get(ticket.tenantId);
                      return (
                        <div key={ticket.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-800/30">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-white text-sm">{ticket.subject}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  ticket.status === 'Resolvido'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : ticket.status === 'Em Atendimento'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {ticket.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300">{ticket.description || 'Sem descrição adicional.'}</p>
                            <p className="text-[11px] text-slate-400">
                              Empresa: <strong className="text-slate-200">{tInfo?.name || ticket.tenantId}</strong> • {ticket.createdAt}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {ticket.status !== 'Em Atendimento' && (
                              <button
                                onClick={() => handleUpdateTicketStatus(ticket, 'Em Atendimento')}
                                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-bold cursor-pointer"
                              >
                                Em Atendimento
                              </button>
                            )}
                            {ticket.status !== 'Resolvido' && (
                              <button
                                onClick={() => handleUpdateTicketStatus(ticket, 'Resolvido')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                              >
                                Marcar Resolvido
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Paginação de Chamados */}
                    <div className="px-4 py-3 bg-slate-900/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
                      <div className="flex items-center gap-3">
                        <span>
                          Mostrando{' '}
                          <strong className="text-white">
                            {(safeTicketPage - 1) * ticketsPerPage + 1}–
                            {Math.min(safeTicketPage * ticketsPerPage, filteredSupportTickets.length)}
                          </strong>{' '}
                          de <strong className="text-white">{filteredSupportTickets.length}</strong> chamados
                        </span>
                        <select
                          value={ticketsPerPage}
                          onChange={(e) => setTicketsPerPage(Number(e.target.value))}
                          className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer"
                        >
                          <option value={10}>10 / página</option>
                          <option value={25}>25 / página</option>
                          <option value={50}>50 / página</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeTicketPage <= 1}
                          onClick={() => setTicketPage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Anterior
                        </button>
                        <span className="px-2.5 font-bold text-white">
                          Página {safeTicketPage} de {totalTicketPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeTicketPage >= totalTicketPages}
                          onClick={() => setTicketPage((p) => Math.min(totalTicketPages, p + 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Próxima
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ABA 3: AUDITORIA */}
          {activeTab === 'auditoria' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">Auditoria & Logs de Segurança</h2>
                <p className="text-sm text-slate-400 mt-1">
                  Trilha real de operações administrativas registradas em <code className="text-purple-300">public.audit_logs</code>.
                </p>
              </div>

              <div className="bg-[#1e293b] rounded-2xl border border-slate-800 overflow-hidden">
                {isLoading ? (
                  <div className="py-12 text-center text-slate-400 text-sm">Carregando logs de auditoria...</div>
                ) : auditLogs.length === 0 ? (
                  <div className="py-12 text-center text-slate-500 text-sm">
                    Nenhum registro de auditoria encontrado ainda. Ações administrativas aparecerão aqui automaticamente.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800">
                          <th className="py-3 px-4">Data / Hora</th>
                          <th className="py-3 px-4">Ação</th>
                          <th className="py-3 px-4">Recurso</th>
                          <th className="py-3 px-4">Empresa</th>
                          <th className="py-3 px-4">Detalhes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {paginatedAuditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-800/40">
                            <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                              {new Date(log.createdAt).toLocaleString('pt-BR')}
                            </td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono font-bold text-[10px]">
                                {log.action}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-300 font-mono">{log.resource}</td>
                            <td className="py-3 px-4 text-slate-300">
                              {log.tenantId ? tenantMap.get(log.tenantId)?.name || log.tenantId.slice(0, 8) : 'Global'}
                            </td>
                            <td className="py-3 px-4 text-slate-400 font-mono text-[11px] max-w-md truncate">
                              {JSON.stringify(log.details)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Paginação de Auditoria */}
                    <div className="px-4 py-3 bg-slate-900/50 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
                      <div className="flex items-center gap-3">
                        <span>
                          Mostrando{' '}
                          <strong className="text-white">
                            {(safeAuditPage - 1) * auditsPerPage + 1}–
                            {Math.min(safeAuditPage * auditsPerPage, auditLogs.length)}
                          </strong>{' '}
                          de <strong className="text-white">{auditLogs.length}</strong> registros
                        </span>
                        <select
                          value={auditsPerPage}
                          onChange={(e) => setAuditsPerPage(Number(e.target.value))}
                          className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer"
                        >
                          <option value={10}>10 / página</option>
                          <option value={25}>25 / página</option>
                          <option value={50}>50 / página</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeAuditPage <= 1}
                          onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Anterior
                        </button>
                        <span className="px-2.5 font-bold text-white">
                          Página {safeAuditPage} de {totalAuditPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeAuditPage >= totalAuditPages}
                          onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Próxima
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modal Configurar Z-API da Empresa (Modelo B - Provisionamento SaaS) */}
      {zapiTenant && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#1e293b] border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Instância Z-API • {zapiTenant.name}</h3>
                <p className="text-[11px] text-slate-400">
                  Configure aqui para que o cliente apenas leia o QR Code no painel dele.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZapiTenant(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveTenantZapi} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Instance ID</label>
                <input
                  type="text"
                  value={zapiForm.instanceId}
                  onChange={(e) => setZapiForm((p) => ({ ...p, instanceId: e.target.value }))}
                  placeholder="ID da instância na Z-API"
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Token da Instância</label>
                <input
                  type="password"
                  value={zapiForm.token}
                  onChange={(e) => setZapiForm((p) => ({ ...p, token: e.target.value }))}
                  placeholder="Token da instância"
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Client-Token (Segurança da Conta)</label>
                <input
                  type="password"
                  value={zapiForm.clientToken}
                  onChange={(e) => setZapiForm((p) => ({ ...p, clientToken: e.target.value }))}
                  placeholder="Client-Token da conta Z-API"
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setZapiTenant(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingZapi}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSavingZapi ? 'Salvando...' : 'Salvar Z-API'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova Empresa */}
      {isNewTenantOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#1e293b] border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Cadastrar Nova Empresa</h3>
              <button
                type="button"
                onClick={() => setIsNewTenantOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateTenant} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome da Empresa *</label>
                <input
                  type="text"
                  required
                  value={newTenantForm.name}
                  onChange={(e) => setNewTenantForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Segmento</label>
                  <select
                    value={newTenantForm.type}
                    onChange={(e) => setNewTenantForm((p) => ({ ...p, type: e.target.value as Tenant['type'] }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none"
                  >
                    <option value="clinica">Clínica / Estética</option>
                    <option value="barbearia">Barbearia</option>
                    <option value="salao">Salão de Beleza</option>
                    <option value="estetica">Estética</option>
                    <option value="outro">Outro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Mensalidade (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newTenantForm.monthlyFee}
                    onChange={(e) => setNewTenantForm((p) => ({ ...p, monthlyFee: parseFloat(e.target.value) || 0 }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nome do Responsável *</label>
                <input
                  type="text"
                  required
                  value={newTenantForm.ownerName}
                  onChange={(e) => setNewTenantForm((p) => ({ ...p, ownerName: e.target.value }))}
                  className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">E-mail</label>
                  <input
                    type="email"
                    value={newTenantForm.ownerEmail}
                    onChange={(e) => setNewTenantForm((p) => ({ ...p, ownerEmail: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">WhatsApp</label>
                  <input
                    type="tel"
                    value={newTenantForm.ownerPhone}
                    onChange={(e) => setNewTenantForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewTenantOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Salvando...' : 'Criar Empresa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Alterar Plano / Mensalidade / Estender Trial */}
      {billingTenant && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setBillingTenant(null)}
        >
          <div
            className="w-full max-w-lg bg-[#1e293b] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Plano, Mensalidade & Trial</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">{billingTenant.name} (/{billingTenant.slug})</p>
              </div>
              <button
                type="button"
                onClick={() => setBillingTenant(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveBilling} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Plano</label>
                  <select
                    value={billingForm.currentPlan}
                    onChange={(e) => {
                      const val = e.target.value as 'starter' | 'pro' | 'enterprise';
                      const mapLabel = { starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise' };
                      const mapFee = { starter: 97, pro: 197, enterprise: 297 };
                      setBillingForm((prev) => ({
                        ...prev,
                        currentPlan: val,
                        plan: mapLabel[val],
                        monthlyFee: mapFee[val],
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white cursor-pointer"
                  >
                    <option value="starter">Starter (R$ 97/mês)</option>
                    <option value="pro">Pro (R$ 197/mês)</option>
                    <option value="enterprise">Enterprise (R$ 297/mês)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Mensalidade (R$)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={billingForm.monthlyFee}
                    onChange={(e) => setBillingForm((prev) => ({ ...prev, monthlyFee: Number(e.target.value) }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Status da Assinatura</label>
                  <select
                    value={billingForm.subscriptionStatus}
                    onChange={(e) =>
                      setBillingForm((prev) => ({
                        ...prev,
                        subscriptionStatus: e.target.value as any,
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white cursor-pointer"
                  >
                    <option value="trial">Trial (Período de Testes)</option>
                    <option value="active">Ativo (Assinante Pagante)</option>
                    <option value="past_due">Em Atraso</option>
                    <option value="suspended">Suspenso</option>
                    <option value="canceled">Cancelado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Fim do Trial</label>
                  <input
                    type="date"
                    value={billingForm.trialEndsAt}
                    onChange={(e) => setBillingForm((prev) => ({ ...prev, trialEndsAt: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                <span className="text-[11px] font-bold text-slate-300 block">Atalhos rápidos para estender Trial:</span>
                <div className="flex flex-wrap gap-2">
                  {[7, 15, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleExtendTrialDays(d)}
                      className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600 text-purple-200 hover:text-white font-bold cursor-pointer transition-colors"
                    >
                      + {d} dias de Trial
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBillingTenant(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingBilling}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSavingBilling ? 'Salvando...' : 'Salvar Plano / Trial'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmação Estilizada de Exclusão de Empresa */}
      {deletingTenant && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeletingTenant(null)}
        >
          <div
            className="w-full max-w-md bg-[#1e293b] border border-rose-500/30 rounded-2xl shadow-2xl overflow-hidden text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">delete_forever</span>
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Excluir empresa permanentemente?</h3>
                <p className="text-slate-300 mt-1 leading-relaxed">
                  Você está prestes a excluir <strong className="text-white">{deletingTenant.name}</strong>{' '}
                  (<span className="font-mono text-slate-400">/{deletingTenant.slug}</span>). Todos os dados vinculados a esta empresa serão removidos.
                </p>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-900/60 border-t border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTenant(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingTenant}
                onClick={handleConfirmDeleteTenant}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeletingTenant ? 'Excluindo...' : 'Sim, excluir empresa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
