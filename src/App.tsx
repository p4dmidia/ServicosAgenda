import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ScreenType, Appointment, AppointmentStatus, Client, ServiceItem, Professional, Tenant } from './types';
import { supabase } from './lib/supabase';
import { TenantProvider, useTenant } from './context/TenantContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthContainer } from './components/auth/AuthContainer';
import { AuthLoadingSplash } from './components/auth/AuthLoadingSplash';
import {
  fetchAppointmentsFromSupabase,
  createAppointmentInSupabase,
  updateAppointmentStatusInSupabase,
} from './services/appointmentService';
import {
  fetchClientsFromSupabase,
  createClientInSupabase,
  deleteClientInSupabase,
} from './services/clientService';
import {
  fetchServicesFromSupabase,
  createServiceInSupabase,
  updateServiceInSupabase,
  deleteServiceInSupabase,
  fetchProfessionalsFromSupabase,
  createProfessionalInSupabase,
  updateProfessionalInSupabase,
  deleteProfessionalInSupabase,
  ProfessionalWriteInput,
} from './services/catalogService';
import { fetchTenantBySlugFromSupabase } from './services/tenantService';
import { sendZapiTextMessage } from './services/zapiService';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { DashboardView } from './components/DashboardView';
import { AgendaView } from './components/AgendaView';
import { ClientesView } from './components/ClientesView';
import { ProfissionaisView } from './components/ProfissionaisView';
import { ServicosView } from './components/ServicosView';
import { WhatsAppView } from './components/WhatsAppView';
import { FinanceiroView } from './components/FinanceiroView';
import { PagamentosView } from './components/PagamentosView';
import { FidelidadeView } from './components/FidelidadeView';
import { ClubeAssinaturaView } from './components/ClubeAssinaturaView';
import { EstoqueView } from './components/EstoqueView';
import { AfiliadosView } from './components/AfiliadosView';
import { ChatbotFlowView } from './components/ChatbotFlowView';
import { MarketingView } from './components/MarketingView';
import { RelatoriosView } from './components/RelatoriosView';
import { AjudaSuporteView } from './components/AjudaSuporteView';
import { ConfiguracoesView } from './components/ConfiguracoesView';
import { SuperAdminView } from './components/SuperAdminView';
import { PublicBookingView } from './components/PublicBookingView';
import { FormulariosAnamneseView } from './components/FormulariosAnamneseView';
import { NewAppointmentModal } from './components/NewAppointmentModal';
import { NewClientModal } from './components/NewClientModal';
import { QuickCampaignModal } from './components/QuickCampaignModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { SaaSTrialBanner } from './components/saas/SaaSTrialBanner';
import { SaaSPlanModal } from './components/saas/SaaSPlanModal';
import { useOnboardingTour } from './hooks/useOnboardingTour';
import { GuidedTourOverlay } from './components/onboarding/GuidedTourOverlay';
import { FloatingHelpWidget } from './components/onboarding/FloatingHelpWidget';
import {
  canAccessScreen,
  getEffectivePermissions,
  getFirstAllowedScreen,
} from './utils/permissions';

interface MainLayoutProps {
  screen?: ScreenType;
  onNavigate?: (screen: ScreenType) => void;
}

function MainLayout({ screen = 'visao-geral', onNavigate }: MainLayoutProps) {
  const [internalScreen, setInternalScreen] = useState<ScreenType>(screen);
  const currentScreen = screen || internalScreen;

  const handleScreenChange = (newScreen: ScreenType) => {
    setInternalScreen(newScreen);
    if (onNavigate) {
      onNavigate(newScreen);
    }
  };

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSaaSPlanModalOpen, setIsSaaSPlanModalOpen] = useState(false);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);

  const { activeTenant, isLoadingTenants } = useTenant();
  const { isSuperAdmin, user, activeMembership, isAccountDeactivated, signOut } = useAuth();

  const effectivePermissions = getEffectivePermissions(
    activeMembership?.role,
    activeMembership?.permissions,
    isSuperAdmin
  );

  const isCurrentScreenAllowed = canAccessScreen(
    currentScreen,
    activeMembership?.role,
    activeMembership?.permissions,
    isSuperAdmin
  );

  // Redireciona automaticamente se um funcionário tentar acessar uma tela sem permissão
  useEffect(() => {
    if (!isSuperAdmin && activeMembership && !isCurrentScreenAllowed) {
      const fallback = getFirstAllowedScreen(
        activeMembership.role,
        activeMembership.permissions,
        isSuperAdmin
      );
      handleScreenChange(fallback);
    }
  }, [isSuperAdmin, activeMembership, isCurrentScreenAllowed]);

  const restrictedProfId =
    !isSuperAdmin &&
    activeMembership?.role?.toLowerCase() !== 'owner' &&
    effectivePermissions.onlyOwnAgenda &&
    activeMembership?.professional_id
      ? activeMembership.professional_id
      : null;

  const agendaProfessionals = restrictedProfId
    ? professionals.filter((p) => p.id === restrictedProfId)
    : professionals;

  const agendaAppointments = restrictedProfId
    ? appointments.filter((a) => {
        if (a.professionalId && a.professionalId === restrictedProfId) return true;
        const matchedProf = professionals.find((p) => p.id === restrictedProfId);
        return Boolean(
          matchedProf &&
            a.professional &&
            a.professional.toLowerCase() === matchedProf.name.toLowerCase()
        );
      })
    : appointments;

  // Load appointments, clients, services and professionals from Supabase when tenant changes
  const loadTenantData = useCallback(async () => {
    if (!activeTenant?.id) return;

    try {
      const slugOrName = activeTenant.slug || activeTenant.name;
      const [remoteAppointments, remoteClients, remoteServices, remoteProfessionals] = await Promise.all([
        fetchAppointmentsFromSupabase(activeTenant.id, slugOrName).catch(() => []),
        fetchClientsFromSupabase(activeTenant.id, slugOrName).catch(() => []),
        fetchServicesFromSupabase(activeTenant.id, slugOrName).catch(() => []),
        fetchProfessionalsFromSupabase(activeTenant.id, slugOrName).catch(() => []),
      ]);

      setAppointments(remoteAppointments || []);
      setClients(remoteClients || []);
      setServices(remoteServices || []);
      setProfessionals(remoteProfessionals || []);
    } catch (err) {
      console.warn('Erro ao carregar dados do tenant do Supabase:', err);
    }
  }, [activeTenant?.id, activeTenant?.slug, activeTenant?.name]);

  useEffect(() => {
    loadTenantData();
  }, [loadTenantData]);

  // Realtime subscription on Supabase tables for active tenant
  useEffect(() => {
    if (!activeTenant?.id) return;

    const slugOrName = activeTenant.slug || activeTenant.name;

    const channel = supabase
      .channel(`tenant-live-data-${activeTenant.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        () => {
          fetchAppointmentsFromSupabase(activeTenant.id, slugOrName).then(setAppointments).catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clients' },
        () => {
          fetchClientsFromSupabase(activeTenant.id, slugOrName).then(setClients).catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'services' },
        () => {
          fetchServicesFromSupabase(activeTenant.id, slugOrName).then(setServices).catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'professionals' },
        () => {
          fetchProfessionalsFromSupabase(activeTenant.id, slugOrName).then(setProfessionals).catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeTenant?.id, activeTenant?.slug, activeTenant?.name]);

  // Modals
  const [isNewAppointmentOpen, setIsNewAppointmentOpen] = useState(false);
  const [isNewClientOpen, setIsNewClientOpen] = useState(false);
  const [isCampaignOpen, setIsCampaignOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // WhatsApp active conversation target
  const [activeChat, setActiveChat] = useState<{ phone?: string; name?: string }>({
    name: 'Cliente',
    phone: '',
  });

  // Toast notifications
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const tourAllowedScreens =
    isSuperAdmin || !activeMembership?.role || activeMembership.role.toLowerCase() === 'owner'
      ? undefined
      : effectivePermissions.allowedScreens;

  const onboardingTour = useOnboardingTour({
    tenantId: activeTenant?.id,
    userId: user?.id,
    allowedScreens: tourAllowedScreens,
    onNavigate: (newScreen) => {
      handleScreenChange(newScreen);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onTriggerToast: showToast,
  });

  const handleOpenWhatsAppChat = (phone?: string, name?: string, contextText?: string) => {
    if (phone && phone.replace(/\D/g, '').length >= 8) {
      let cleanPhone = phone.replace(/\D/g, '');
      if (cleanPhone.length >= 10 && !cleanPhone.startsWith('55')) {
        cleanPhone = `55${cleanPhone}`;
      }
      const text = contextText || `Olá, ${name ? name.split(' ')[0] : ''}! Tudo bem? Sou da equipe da ${activeTenant?.name || 'nossa empresa'}.`;
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
      showToast(`Abrindo conversa de ${name || 'cliente'} no WhatsApp Web`);
      return;
    }
    if (name) {
      setActiveChat({ phone, name });
    }
    handleScreenChange('whatsapp');
    showToast(`Abrindo Central do WhatsApp da empresa`);
  };

  const handleAddAppointment = async (newApt: Appointment) => {
    if (!activeTenant?.id) {
      showToast('Nenhuma empresa ativa para salvar o agendamento.');
      return;
    }

    const tempId = newApt.id || `apt-${Date.now()}`;
    const aptWithId = { ...newApt, id: tempId, tenantId: activeTenant.id };

    setAppointments((prev) => [aptWithId, ...prev]);

    try {
      const saved = await createAppointmentInSupabase({
        ...aptWithId,
        tenantId: activeTenant.id,
      });
      setAppointments((prev) =>
        prev.map((apt) => (apt.id === tempId ? saved : apt))
      );

      // Se um novo cliente foi criado automaticamente pelo agendamento, atualiza a carteira de clientes imediatamente
      const clientAlreadyInList = saved.clientId
        ? clients.some((c) => c.id === saved.clientId)
        : false;
      if (!newApt.clientId || !clientAlreadyInList) {
        fetchClientsFromSupabase(activeTenant.id)
          .then((freshClients) => setClients(freshClients))
          .catch((e) => console.warn('Aviso ao atualizar lista de clientes:', e));
      }

      showToast(
        !newApt.clientId && !clientAlreadyInList
          ? `Agendamento salvo e cliente ${saved.clientName} cadastrado automaticamente!`
          : `Agendamento de ${saved.clientName} às ${saved.time} salvo no banco de dados!`
      );

      // Disparo automático de WhatsApp via Z-API
      if (newApt.clientPhone && newApt.clientPhone.replace(/\D/g, '').length >= 8) {
        const tenantSettings = (activeTenant.settings as any) || {};
        const zapiConfig = {
          instanceId: tenantSettings.zapiInstanceId,
          token: tenantSettings.zapiToken,
          clientToken: tenantSettings.zapiClientToken,
        };

        let dateFormatted = newApt.date || 'Hoje';
        if (dateFormatted.includes('-')) {
          const [y, m, d] = dateFormatted.split('-');
          if (y && m && d) {
            const dt = new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
            const weekdays = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
            const weekday = weekdays[dt.getDay()] || '';
            dateFormatted = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}${weekday ? ` (${weekday})` : ''}`;
          }
        }
        const msg = `Olá, ${newApt.clientName.split(' ')[0]}! ✨\n\nConfirmamos seu horário na *${activeTenant.name}*:\n💇 Procedimento: *${newApt.service}*\n📅 Data: *${dateFormatted} às ${newApt.time}*\n👤 Profissional: *${newApt.professional}*\n\nQualquer dúvida, estamos à disposição!`;

        sendZapiTextMessage({
          phone: newApt.clientPhone,
          message: msg,
          config: zapiConfig,
        }).then((res) => {
          if (res.success) {
            showToast(`Confirmação enviada via WhatsApp para ${newApt.clientName}!`);
          }
        }).catch(() => {});
      }
    } catch (err: any) {
      setAppointments((prev) => prev.filter((apt) => apt.id !== tempId));
      console.error('Falha ao persistir agendamento no Supabase:', err);
      const cleanMsg = (err?.message || 'Erro ao salvar agendamento no banco de dados.')
        .replace('HORARIO_INDISPONIVEL:', '')
        .trim();
      showToast(cleanMsg);
      throw err;
    }
  };

  const handleUpdateAppointmentStatus = async (id: string, newStatus: AppointmentStatus) => {
    const previous = appointments.find((apt) => apt.id === id)?.status;
    setAppointments((prev) =>
      prev.map((apt) => (apt.id === id ? { ...apt, status: newStatus } : apt))
    );

    try {
      await updateAppointmentStatusInSupabase(id, newStatus);
      if (newStatus === 'CONCLUIDO' && activeTenant?.id) {
        fetchClientsFromSupabase(activeTenant.id)
          .then((freshClients) => setClients(freshClients))
          .catch(() => {});
        showToast('Procedimento concluído e salvo no histórico do cliente!');
      } else {
        showToast(`Status atualizado para: ${newStatus}`);
      }
    } catch (err: any) {
      if (previous) {
        setAppointments((prev) =>
          prev.map((apt) => (apt.id === id ? { ...apt, status: previous } : apt))
        );
      }
      console.error('Falha ao atualizar status no Supabase:', err);
      showToast(err?.message || 'Erro ao atualizar status no banco de dados.');
    }
  };

  const handleAddClient = async (newClientData: { name: string; phone: string; email: string; favoriteService: string }) => {
    if (!activeTenant?.id) {
      showToast('Nenhuma empresa ativa para cadastrar cliente.');
      return;
    }

    const tempId = `client-${Date.now()}`;
    const newClient: Client = {
      id: tempId,
      tenantId: activeTenant.id,
      name: newClientData.name,
      phone: newClientData.phone,
      email: newClientData.email,
      favoriteService: newClientData.favoriteService,
      initials: newClientData.name
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase(),
      lastVisit: 'Hoje',
      totalSpent: 0,
      status: 'Novo',
    };
    setClients((prev) => [newClient, ...prev]);

    try {
      const saved = await createClientInSupabase({
        tenantId: activeTenant.id,
        name: newClientData.name,
        phone: newClientData.phone,
        email: newClientData.email,
        favoriteService: newClientData.favoriteService,
      });
      setClients((prev) =>
        prev.map((c) => (c.id === tempId ? saved : c))
      );
      showToast(`Cliente ${saved.name} cadastrado com sucesso!`);

      if (newClientData.phone && newClientData.phone.replace(/\D/g, '').length >= 8) {
        const tenantSettings = (activeTenant.settings as any) || {};
        const zapiConfig = {
          instanceId: tenantSettings.zapiInstanceId,
          token: tenantSettings.zapiToken,
          clientToken: tenantSettings.zapiClientToken,
        };
        const portalUrl = `${window.location.origin}/portal/${activeTenant.slug}`;
        const welcomeMsg = `Olá, ${newClientData.name.split(' ')[0]}! ✨\n\nSeja muito bem-vindo(a) à *${activeTenant.name}*!\n\nSeu cadastro foi realizado com sucesso. Você pode acompanhar seus agendamentos, cupons e benefícios através do nosso Portal exclusivo:\n🔗 ${portalUrl}\n\nFicamos à disposição!`;

        sendZapiTextMessage({
          phone: newClientData.phone,
          message: welcomeMsg,
          config: zapiConfig,
        }).then((res) => {
          if (res.success) {
            showToast(`Boas-vindas enviadas no WhatsApp de ${newClientData.name}!`);
          }
        }).catch(() => {});
      }
    } catch (err: any) {
      setClients((prev) => prev.filter((c) => c.id !== tempId));
      console.error('Falha ao salvar cliente no Supabase:', err);
      showToast(err?.message || 'Erro ao salvar cliente no banco de dados.');
    }
  };

  const handleDeleteClient = async (id: string) => {
    try {
      await deleteClientInSupabase(id);
      setClients((prev) => prev.filter((c) => c.id !== id));
      showToast('Cliente excluído com sucesso!');
    } catch (err: any) {
      console.error('Erro ao excluir cliente:', err);
      showToast(err?.message || 'Erro ao excluir cliente no banco de dados.');
    }
  };

  const handleAddProfessional = async (prof: ProfessionalWriteInput) => {
    if (!activeTenant?.id) return;
    const created = await createProfessionalInSupabase(activeTenant.id, prof);
    setProfessionals((prev) => [...prev, created]);
  };

  const handleUpdateProfessional = async (id: string, prof: Partial<ProfessionalWriteInput>) => {
    const updated = await updateProfessionalInSupabase(id, prof, activeTenant?.id);
    setProfessionals((prev) => prev.map((p) => (p.id === id ? updated : p)));
  };

  const handleDeleteProfessional = async (id: string) => {
    await deleteProfessionalInSupabase(id, activeTenant?.id);
    setProfessionals((prev) => prev.filter((p) => p.id !== id));
  };

  const handleAddService = async (service: Omit<ServiceItem, 'id' | 'tenantId'>) => {
    if (!activeTenant?.id) return;
    const created = await createServiceInSupabase(activeTenant.id, service);
    setServices((prev) => [...prev, created]);
  };

  const handleUpdateService = async (id: string, service: Partial<Omit<ServiceItem, 'id' | 'tenantId'>>) => {
    const updated = await updateServiceInSupabase(id, service, activeTenant?.id);
    setServices((prev) => prev.map((s) => (s.id === id ? updated : s)));
  };

  const handleDeleteService = async (id: string) => {
    await deleteServiceInSupabase(id, activeTenant?.id);
    setServices((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="flex min-h-screen bg-[#f8f9fa] text-[#131b2e] font-sans antialiased overflow-x-hidden">
      {/* Sidebar Navigation */}
      <Sidebar
        currentScreen={currentScreen}
        appointmentsCount={appointments.length}
        onNavigate={(s) => {
          handleScreenChange(s);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onSelectScreen={(s) => {
          handleScreenChange(s);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        isMobileOpen={isMobileMenuOpen}
        isOpenMobile={isMobileMenuOpen}
        highlightedTourScreen={onboardingTour.highlightedScreen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
      />

      {/* Main Layout Area */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-64">
        {/* Top Header */}
        <Header
          currentScreen={currentScreen}
          notifications={appointments
            .filter((a) => a.status === 'AGUARDANDO CONFIRMAÇÃO' || a.status === 'AGENDADO')
            .slice(0, 5)
            .map((a) => ({
              id: a.id,
              title: `${a.status === 'AGUARDANDO CONFIRMAÇÃO' ? 'Aguardando confirmação' : 'Novo agendamento'}`,
              desc: `${a.clientName} — ${a.service} (${a.date || 'Hoje'} às ${a.time})`,
              time: a.time,
            }))}
          onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          onOpenMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenSearch={() => setIsCommandPaletteOpen(true)}
          onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
          onOpenWhatsApp={() => handleScreenChange('whatsapp')}
          onTriggerToast={showToast}
          onNavigate={(s) => handleScreenChange(s)}
        />

        {/* 7-Day SaaS Trial / Subscription Banner */}
        <div className="pt-16">
          <SaaSTrialBanner onOpenUpgradeModal={() => setIsSaaSPlanModalOpen(true)} />
        </div>

        {/* Dynamic Screen Content */}
        <main className="flex-1 px-4 sm:px-6 md:px-8 pt-4 pb-8 max-w-7xl w-full mx-auto">
          {isAccountDeactivated ? (
            <div className="min-h-[380px] flex flex-col items-center justify-center p-6 text-center bg-white rounded-2xl border border-rose-200 shadow-xs mt-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
                <span className="material-symbols-outlined text-3xl">block</span>
              </div>
              <h2 className="text-lg font-bold text-[#131b2e]">Acesso Desativado</h2>
              <p className="text-xs sm:text-sm text-[#7b7487] max-w-md mt-1">
                Seu acesso de funcionário foi desativado ou removido pelo administrador da empresa.
                Entre em contato com o proprietário para reativar seu login.
              </p>
              <button
                type="button"
                onClick={() => signOut()}
                className="mt-4 px-5 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold cursor-pointer"
              >
                Sair da Conta
              </button>
            </div>
          ) : !activeTenant && currentScreen !== 'super-admin' ? (
            isLoadingTenants ? (
              <div className="min-h-[360px] flex flex-col items-center justify-center p-6 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#7c3aed] flex items-center justify-center text-white shadow-lg mb-3 animate-pulse">
                  <span className="material-symbols-outlined animate-spin text-2xl">sync</span>
                </div>
                <p className="text-sm font-semibold text-[#131b2e]">Carregando dados da empresa...</p>
                <p className="text-xs text-[#7b7487] mt-1">Sincronizando sua conta com o Supabase.</p>
              </div>
            ) : (
              <div className="min-h-[360px] flex flex-col items-center justify-center p-6 text-center bg-white rounded-2xl border border-[#eaedff] shadow-xs mt-4">
                <div className="w-14 h-14 rounded-2xl bg-purple-50 text-[#7c3aed] flex items-center justify-center mb-3">
                  <span className="material-symbols-outlined text-3xl">storefront</span>
                </div>
                <h2 className="text-lg font-bold text-[#131b2e]">Nenhuma empresa ativa encontrada</h2>
                <p className="text-xs sm:text-sm text-[#7b7487] max-w-md mt-1">
                  Não foi possível localizar um estabelecimento vinculado à sua sessão atual.
                </p>
              </div>
            )
          ) : (
          <>
          {currentScreen === 'visao-geral' && (
            <DashboardView
              appointments={appointments}
              todaySchedule={appointments}
              upcomingAppointments={appointments}
              clients={clients}
              professionals={professionals}
              services={services}
              onNavigate={(s) => handleScreenChange(s)}
              onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
              onOpenNewClient={() => setIsNewClientOpen(true)}
              onOpenCampaign={() => setIsCampaignOpen(true)}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'agenda' && (
            <AgendaView
              appointments={agendaAppointments}
              professionals={agendaProfessionals}
              onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
              onNavigate={(s) => handleScreenChange(s)}
              onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
              onAddAppointment={handleAddAppointment}
            />
          )}

          {currentScreen === 'agendamento-online' && (
            <PublicBookingView
              appointments={appointments}
              services={services}
              professionals={professionals}
              clients={clients}
              onAddAppointment={(savedApt) =>
                setAppointments((prev) => [savedApt, ...prev.filter((a) => a.id !== savedApt.id)])
              }
              onNavigate={(s) => handleScreenChange(s)}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'clientes' && (
            <ClientesView
              clients={clients}
              appointments={appointments}
              onOpenNewClient={() => setIsNewClientOpen(true)}
              onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
              onOpenCampaign={() => setIsCampaignOpen(true)}
              onDeleteClient={handleDeleteClient}
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
            />
          )}

          {currentScreen === 'profissionais' && (
            <ProfissionaisView
              professionals={professionals}
              appointments={appointments}
              onNavigate={handleScreenChange}
              onAddProfessional={handleAddProfessional}
              onUpdateProfessional={handleUpdateProfessional}
              onDeleteProfessional={handleDeleteProfessional}
              onTriggerToast={showToast}
              onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
            />
          )}

          {currentScreen === 'servicos' && (
            <ServicosView
              services={services}
              onAddService={handleAddService}
              onUpdateService={handleUpdateService}
              onDeleteService={handleDeleteService}
              onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'formularios' && (
            <FormulariosAnamneseView
              services={services}
              clients={clients}
              appointments={appointments}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'whatsapp' && (
            <WhatsAppView
              clients={clients}
              appointments={appointments}
              onTriggerToast={showToast}
              onOpenUpgradeModal={() => setIsSaaSPlanModalOpen(true)}
              activeChatPhone={activeChat.phone}
              activeChatName={activeChat.name}
            />
          )}

          {currentScreen === 'agente-ia' && (
            <ChatbotFlowView
              onTriggerToast={showToast}
              onOpenUpgradeModal={() => setIsSaaSPlanModalOpen(true)}
            />
          )}

          {currentScreen === 'financeiro' && (
            <FinanceiroView
              appointments={appointments}
              services={services}
              professionals={professionals}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'pagamentos' && (
            <PagamentosView
              appointments={appointments}
              clients={clients}
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
            />
          )}

          {currentScreen === 'marketing' && (
            <MarketingView
              clients={clients}
              appointments={appointments}
              services={services}
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
            />
          )}

          {currentScreen === 'fidelidade' && (
            <FidelidadeView
              clients={clients}
              appointments={appointments}
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
            />
          )}

          {currentScreen === 'clube-de-assinatura' && (
            <ClubeAssinaturaView
              clients={clients}
              appointments={appointments}
              services={services}
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
            />
          )}

          {currentScreen === 'estoque' && (
            <EstoqueView
              services={services}
              professionals={professionals}
              appointments={appointments}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'afiliados' && (
            <AfiliadosView
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
            />
          )}

          {currentScreen === 'relatorios' && (
            <RelatoriosView
              appointments={appointments}
              services={services}
              professionals={professionals}
              clients={clients}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'super-admin' && isSuperAdmin && (
            <SuperAdminView
              onNavigate={(s) => handleScreenChange(s)}
              onTriggerToast={showToast}
            />
          )}

          {currentScreen === 'ajuda-e-suporte' && (
            <AjudaSuporteView
              onTriggerToast={showToast}
              onOpenWhatsAppChat={handleOpenWhatsAppChat}
              onNavigate={(s) => handleScreenChange(s)}
              tour={onboardingTour}
              liveContext={{
                tenant: activeTenant,
                servicesCount: services.length,
                professionalsCount: professionals.length,
                clientsCount: clients.length,
                appointmentsCount: appointments.length,
              }}
            />
          )}

          {currentScreen === 'configuracoes' && (
            <ConfiguracoesView onTriggerToast={showToast} />
          )}
          </>
          )}
        </main>
      </div>

      {/* Floating Toast Alert */}
      {toastMessage && (
        <div
          id="toast-notification"
          className="fixed bottom-20 right-6 z-[80] bg-[#131b2e] text-white px-4 py-3 rounded-xl shadow-xl border border-white/10 flex items-center gap-3 animate-in slide-in-from-bottom-5 duration-300 max-w-md"
        >
          <span className="material-symbols-outlined text-emerald-400 text-[1.25rem]">check_circle</span>
          <span className="text-xs sm:text-sm font-medium">{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-white/60 hover:text-white ml-2 p-0.5"
          >
            <span className="material-symbols-outlined text-[1rem]">close</span>
          </button>
        </div>
      )}

      {/* Modals */}
      <NewAppointmentModal
        isOpen={isNewAppointmentOpen}
        onClose={() => setIsNewAppointmentOpen(false)}
        onAddAppointment={handleAddAppointment}
        services={services}
        professionals={professionals}
        clients={clients}
      />

      <NewClientModal
        isOpen={isNewClientOpen}
        onClose={() => setIsNewClientOpen(false)}
        onAddClient={handleAddClient}
        services={services}
      />

      <QuickCampaignModal
        isOpen={isCampaignOpen}
        onClose={() => setIsCampaignOpen(false)}
        onTriggerToast={showToast}
      />

      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectScreen={(s) => handleScreenChange(s)}
        onOpenNewAppointment={() => setIsNewAppointmentOpen(true)}
        onOpenNewClient={() => setIsNewClientOpen(true)}
        onOpenCampaign={() => setIsCampaignOpen(true)}
        onTriggerToast={showToast}
        clients={clients}
        services={services}
      />

      {/* Modal de Planos & Assinatura SaaS */}
      <SaaSPlanModal
        isOpen={isSaaSPlanModalOpen}
        onClose={() => setIsSaaSPlanModalOpen(false)}
        onTriggerToast={showToast}
      />

      {/* Tour Guiado Interativo + Botão Flutuante de Ajuda (100% persistido no Supabase) */}
      {activeTenant && (
        <>
          <GuidedTourOverlay
            tour={onboardingTour}
            companyName={activeTenant.name}
            liveContext={{
              tenant: activeTenant,
              servicesCount: services.length,
              professionalsCount: professionals.length,
              clientsCount: clients.length,
              appointmentsCount: appointments.length,
            }}
          />
          <FloatingHelpWidget
            currentScreen={currentScreen}
            tour={onboardingTour}
            liveContext={{
              tenant: activeTenant,
              servicesCount: services.length,
              professionalsCount: professionals.length,
              clientsCount: clients.length,
              appointmentsCount: appointments.length,
            }}
            onOpenHelpLibrary={() => {
              handleScreenChange('ajuda-e-suporte');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </>
      )}
    </div>
  );
}


import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, useParams } from 'react-router-dom';
import { RoleRedirect } from './routes/RoleRedirect';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { NoAccessView } from './components/auth/NoAccessView';
import { SuperAdminPortal } from './components/admin/SuperAdminPortal';
import { ClientPortal } from './components/client/ClientPortal';
import { LandingPageView } from './components/landing/LandingPageView';

function PublicBookingWrapper() {
  const { slug } = useParams<{ slug: string }>();
  const { tenants } = useTenant();
  const [resolvedTenant, setResolvedTenant] = useState<Tenant | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [bookingAppointments, setBookingAppointments] = useState<Appointment[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Armazena o slug carregado para evitar recarregar ao mudar de aba ou perder foco
  const loadedSlugRef = useRef<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    // Se já carregamos este slug com sucesso, não recarregue nem resete a tela
    if (loadedSlugRef.current === slug && resolvedTenant) {
      return;
    }

    async function loadTenantAndCatalog() {
      if (!slug) {
        setIsLoading(false);
        return;
      }

      // Só exibe tela de carregamento se for a primeira vez abrindo este slug
      if (loadedSlugRef.current !== slug) {
        setIsLoading(true);
      }

      try {
        // 1. First check if it matches in loaded tenants
        let targetTenant =
          tenants.find(
            (t) =>
              t.slug?.toLowerCase() === slug.toLowerCase() ||
              slug.toLowerCase().startsWith(t.slug?.toLowerCase() || '')
          ) || null;

        // 2. If not found in loaded tenants, query Supabase / storage by slug
        if (!targetTenant) {
          targetTenant = await fetchTenantBySlugFromSupabase(slug);
        }

        if (targetTenant && isMounted) {
          setResolvedTenant(targetTenant);
          loadedSlugRef.current = slug;

          // Fetch services, professionals and appointments for this specific tenant
          const [srvs, profs, apts] = await Promise.all([
            fetchServicesFromSupabase(targetTenant.id, targetTenant.slug || targetTenant.name).catch(() => []),
            fetchProfessionalsFromSupabase(targetTenant.id, targetTenant.slug || targetTenant.name).catch(() => []),
            fetchAppointmentsFromSupabase(targetTenant.id, targetTenant.slug || targetTenant.name).catch(() => []),
          ]);

          if (isMounted) {
            setServices(srvs || []);
            setProfessionals(profs || []);
            setBookingAppointments(apts || []);
          }
        }
      } catch (err) {
        console.warn('Erro ao carregar tenant para agendamento público:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadTenantAndCatalog();

    return () => {
      isMounted = false;
    };
  }, [slug]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-2xl bg-[#7c3aed] flex items-center justify-center text-white text-lg font-bold shadow-lg mb-3 animate-pulse">
          <span className="material-symbols-outlined animate-spin text-2xl">sync</span>
        </div>
        <p className="text-sm font-semibold text-[#131b2e]">Carregando agendamento online...</p>
      </div>
    );
  }

  if (!resolvedTenant) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-4 text-center">
        <div className="w-16 h-16 rounded-3xl bg-rose-50 text-rose-600 flex items-center justify-center text-3xl mb-4 shadow-sm">
          <span className="material-symbols-outlined text-[2rem]">domain_disabled</span>
        </div>
        <h2 className="text-xl font-black text-[#131b2e] mb-1">Empresa não encontrada</h2>
        <p className="text-xs text-[#7b7487] max-w-sm mb-6">
          O link de agendamento online que você acessou ({slug}) não está disponível ou foi desativado.
        </p>
        <a
          href="/landing"
          className="px-5 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-all shadow-sm"
        >
          Voltar à Página Inicial
        </a>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] py-6 px-3">
      <PublicBookingView
        tenant={resolvedTenant}
        services={services}
        professionals={professionals}
        appointments={bookingAppointments}
        isPublic={true}
        initialViewMode="preview-cliente"
        onAddAppointment={(newApt) => setBookingAppointments((prev) => [...prev, newApt])}
        onTriggerToast={() => {}}
      />
    </div>
  );
}

function EmpresaApp() {
  const navigate = useNavigate();
  const location = useLocation();

  // Map router pathname to ScreenType if on /app/:screen
  const pathSegment = location.pathname.replace('/app', '').replace('/', '') || 'visao-geral';
  const currentScreen: ScreenType = (pathSegment as ScreenType) || 'visao-geral';

  if (currentScreen === 'super-admin') {
    return <Navigate to="/admin" replace />;
  }

  const handleNavigate = (screen: ScreenType) => {
    if (screen === 'super-admin') {
      navigate('/admin');
      return;
    }
    navigate(`/app/${screen}`);
  };

  return (
    <MainLayout
      screen={currentScreen}
      onNavigate={handleNavigate}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TenantProvider>
        <BrowserRouter>
          <Routes>
            {/* 1. Login / Auth */}
            <Route path="/login" element={<AuthContainer />} />

            {/* 2. Root decider: RoleRedirect */}
            <Route path="/" element={<RoleRedirect />} />

            {/* 3. Sem Acesso (Unlinked authenticated account) */}
            <Route
              path="/sem-acesso"
              element={
                <ProtectedRoute>
                  <NoAccessView />
                </ProtectedRoute>
              }
            />

            {/* 4. Portal Super Admin: /admin/* */}
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute allowedRole="super_admin">
                  <SuperAdminPortal />
                </ProtectedRoute>
              }
            />

            {/* 5. Portal Cliente: /portal, /portal/:slug, /p/:slug */}
            <Route
              path="/portal"
              element={<ClientPortal />}
            />
            <Route
              path="/portal/:slug"
              element={<ClientPortal />}
            />
            <Route
              path="/p/:slug"
              element={<PublicBookingWrapper />}
            />

            {/* 6. Portal Empresa: /app/* */}
            <Route
              path="/app/*"
              element={
                <ProtectedRoute allowedRole="tenant_member">
                  <EmpresaApp />
                </ProtectedRoute>
              }
            />

            {/* 7. Link Público de Agendamento Online por Estabelecimento */}
            <Route
              path="/agendar/:slug"
              element={<PublicBookingWrapper />}
            />

            {/* 8. Landing Page Institucional & Planos */}
            <Route path="/landing" element={<LandingPageView />} />
            <Route path="/planos" element={<LandingPageView />} />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </TenantProvider>
    </AuthProvider>
  );
}

