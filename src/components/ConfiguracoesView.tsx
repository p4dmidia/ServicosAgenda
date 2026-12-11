import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTenant } from '../context/TenantContext';
import { useAuth } from '../context/AuthContext';
import { BookingModality, PricingMode, Professional } from '../types';
import { fetchProfessionalsFromSupabase } from '../services/catalogService';
import { ContractModal } from './auth/ContractModal';
import { TeamUsersManager } from './TeamUsersManager';

interface ConfiguracoesViewProps {
  onTriggerToast: (msg: string) => void;
}

type TabType = 'geral' | 'agenda' | 'notificacoes' | 'integracoes' | 'usuarios';

const ALL_WEEK_DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

function generateSlugFromName(rawName: string): string {
  const normalized = (rawName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
  return normalized || 'minha-empresa';
}

function resizeLogoFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        const maxSize = 256;
        let width = img.width;
        let height = img.height;
        if (width > maxSize || height > maxSize) {
          if (width >= height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Erro ao processar imagem no navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/webp';
        resolve(canvas.toDataURL(outputMime, 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ConfiguracoesView: React.FC<ConfiguracoesViewProps> = ({ onTriggerToast }) => {
  const { activeTenant, updateTenant } = useTenant();
  const { isSuperAdmin, activeMembership } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const logoInputRef = useRef<HTMLInputElement>(null);

  const canManageTeamUsers =
    isSuperAdmin || !activeMembership?.role || activeMembership.role.toLowerCase() === 'owner';

  // Tab persistence via URL search param
  const currentTabFromUrl = searchParams.get('tab') as TabType | null;
  const initialTab: TabType =
    currentTabFromUrl &&
    ['geral', 'agenda', 'notificacoes', 'integracoes', 'usuarios'].includes(currentTabFromUrl) &&
    (currentTabFromUrl !== 'usuarios' || canManageTeamUsers)
      ? currentTabFromUrl
      : 'geral';

  const [activeTab, setActiveTabState] = useState<TabType>(initialTab);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [professionals, setProfessionals] = useState<Professional[]>([]);

  // Consultative / Direct Pricing Mode defaults for the unit
  const [defaultPricingMode, setDefaultPricingMode] = useState<PricingMode>(
    activeTenant?.settings?.defaultPricingMode || 'fixed'
  );
  const [defaultConsultationModalities, setDefaultConsultationModalities] = useState<BookingModality[]>(
    activeTenant?.settings?.defaultConsultationModalities || ['presencial', 'online']
  );
  const [defaultMeetingUrl, setDefaultMeetingUrl] = useState<string>(
    activeTenant?.settings?.defaultMeetingUrl || ''
  );

  // Per-professional customization state (Agenda)
  const [agendaScope, setAgendaScope] = useState<'unit' | string>('unit');
  const [profUseCustomSchedule, setProfUseCustomSchedule] = useState(false);
  const [profOpenTime, setProfOpenTime] = useState('08:00');
  const [profCloseTime, setProfCloseTime] = useState('19:00');
  const [profLunchStart, setProfLunchStart] = useState('12:00');
  const [profLunchEnd, setProfLunchEnd] = useState('13:00');
  const [profIntervalMinutes, setProfIntervalMinutes] = useState('15');
  const [profMinAdvanceHours, setProfMinAdvanceHours] = useState('2');
  const [profWorkDays, setProfWorkDays] = useState<string[]>([
    'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado',
  ]);

  // Per-professional customization state (PIX & Sinal)
  const [pixScope, setPixScope] = useState<'unit' | string>('unit');
  const [profUseCustomPix, setProfUseCustomPix] = useState(false);
  const [profPixKeyType, setProfPixKeyType] = useState<'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria'>('telefone');
  const [profPixKey, setProfPixKey] = useState('');
  const [profPixMerchantName, setProfPixMerchantName] = useState('');
  const [profRequireSignal, setProfRequireSignal] = useState(false);
  const [profSignalPercentage, setProfSignalPercentage] = useState<number>(30);

  useEffect(() => {
    if (!activeTenant?.id) {
      setProfessionals([]);
      return;
    }
    fetchProfessionalsFromSupabase(activeTenant.id)
      .then((list) => setProfessionals(list || []))
      .catch(() => setProfessionals([]));
  }, [activeTenant?.id]);

  // Sync per-professional agenda form whenever scope changes
  useEffect(() => {
    if (agendaScope === 'unit' || !activeTenant) return;
    const prof = professionals.find((p) => p.id === agendaScope);
    const saved =
      activeTenant.settings?.professionalSchedules?.[agendaScope] ||
      (prof ? activeTenant.settings?.professionalSchedules?.[prof.name] : undefined);

    const isCustom = Boolean(saved && saved.useCustomSchedule !== false);
    setProfUseCustomSchedule(isCustom);
    setProfOpenTime(saved?.open || activeTenant.settings?.businessHours?.open || '08:00');
    setProfCloseTime(saved?.close || activeTenant.settings?.businessHours?.close || '19:00');
    setProfLunchStart(saved?.lunchStart || '12:00');
    setProfLunchEnd(saved?.lunchEnd || '13:00');
    setProfIntervalMinutes(String(saved?.intervalMinutes ?? activeTenant.settings?.intervalMinutes ?? 15));
    setProfMinAdvanceHours(String(saved?.minAdvanceHours ?? activeTenant.settings?.minAdvanceHours ?? 2));
    setProfWorkDays(
      saved?.workDays && saved.workDays.length > 0
        ? saved.workDays
        : activeTenant.settings?.workDays || ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
    );
  }, [agendaScope, activeTenant, professionals]);

  // Sync per-professional PIX form whenever scope changes
  useEffect(() => {
    if (pixScope === 'unit' || !activeTenant) return;
    const prof = professionals.find((p) => p.id === pixScope);
    const saved = activeTenant.settings?.professionalPixSettings?.[pixScope];

    setProfUseCustomPix(Boolean(saved?.useCustomPix));
    setProfPixKeyType(saved?.pixKeyType || activeTenant.settings?.depositPixKeyType || 'telefone');
    setProfPixKey(saved?.pixKey || '');
    setProfPixMerchantName(saved?.merchantName || prof?.name || activeTenant.name || '');
    setProfRequireSignal(saved?.allowSignalBooking ?? activeTenant.settings?.allowSignalBooking ?? false);
    setProfSignalPercentage(saved?.depositPercentage ?? activeTenant.settings?.depositPercentage ?? 30);
  }, [pixScope, activeTenant, professionals]);

  const setActiveTab = (tab: TabType) => {
    setActiveTabState(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // Form Geral
  const [name, setName] = useState(activeTenant?.name || '');
  const [slug, setSlug] = useState(activeTenant?.slug || '');
  const [phone, setPhone] = useState(activeTenant?.ownerPhone || '');
  const [email, setEmail] = useState(activeTenant?.ownerEmail || '');
  const [address, setAddress] = useState(activeTenant?.address || '');
  const [logo, setLogo] = useState(activeTenant?.logo || '');
  const [primaryColor, setPrimaryColor] = useState(activeTenant?.settings?.primaryColor || '#7c3aed');

  // Form Agenda
  const [intervalMinutes, setIntervalMinutes] = useState(String(activeTenant?.settings?.intervalMinutes ?? '15'));
  const [minAdvanceHours, setMinAdvanceHours] = useState(String(activeTenant?.settings?.minAdvanceHours ?? '2'));
  const [openTime, setOpenTime] = useState(activeTenant?.settings?.businessHours?.open || '08:00');
  const [closeTime, setCloseTime] = useState(activeTenant?.settings?.businessHours?.close || '19:00');
  const [workDays, setWorkDays] = useState<string[]>(
    activeTenant?.settings?.workDays || ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
  );

  // Form Notificações
  const [reminder24h, setReminder24h] = useState(activeTenant?.settings?.notifications?.reminder24h ?? true);
  const [reminder2h, setReminder2h] = useState(activeTenant?.settings?.notifications?.reminder2h ?? true);
  const [npsReview, setNpsReview] = useState(activeTenant?.settings?.notifications?.npsReview ?? true);
  const [reactivationAlert, setReactivationAlert] = useState(activeTenant?.settings?.notifications?.reactivationAlert ?? true);

  // Form Integrações
  const [pixKey, setPixKey] = useState(activeTenant?.settings?.depositPixKey || activeTenant?.settings?.pixKey || '');
  const [requireSignal, setRequireSignal] = useState(activeTenant?.settings?.allowSignalBooking ?? false);
  const [signalPercentage, setSignalPercentage] = useState<number>(activeTenant?.settings?.depositPercentage ?? 30);

  // Track loaded tenant ID to avoid wiping user edits on unrelated re-renders
  const loadedTenantIdRef = React.useRef<string | null>(null);

  // Keep state synced ONLY when switching to a different tenant ID
  useEffect(() => {
    if (!activeTenant) return;
    if (loadedTenantIdRef.current === activeTenant.id) return;
    loadedTenantIdRef.current = activeTenant.id;

    setName(activeTenant.name || '');
    setSlug(activeTenant.slug || '');
    setPhone(activeTenant.ownerPhone || '');
    setEmail(activeTenant.ownerEmail || '');
    setAddress(activeTenant.address || '');
    setLogo(activeTenant.logo || '');
    setPrimaryColor(activeTenant.settings?.primaryColor || '#7c3aed');

    setOpenTime(activeTenant.settings?.businessHours?.open || '08:00');
    setCloseTime(activeTenant.settings?.businessHours?.close || '19:00');
    setIntervalMinutes(String(activeTenant.settings?.intervalMinutes ?? '15'));
    setMinAdvanceHours(String(activeTenant.settings?.minAdvanceHours ?? '2'));
    if (activeTenant.settings?.workDays) {
      setWorkDays(activeTenant.settings.workDays);
    }

    setReminder24h(activeTenant.settings?.notifications?.reminder24h ?? true);
    setReminder2h(activeTenant.settings?.notifications?.reminder2h ?? true);
    setNpsReview(activeTenant.settings?.notifications?.npsReview ?? true);
    setReactivationAlert(activeTenant.settings?.notifications?.reactivationAlert ?? true);

    setPixKey(activeTenant.settings?.depositPixKey || activeTenant.settings?.pixKey || '');
    setRequireSignal(activeTenant.settings?.allowSignalBooking ?? false);
    setSignalPercentage(activeTenant.settings?.depositPercentage ?? 30);
  }, [activeTenant]);

  if (!activeTenant) {
    return (
      <div className="min-h-[280px] flex flex-col items-center justify-center p-6 text-center">
        <span className="material-symbols-outlined animate-spin text-[#7c3aed] text-3xl mb-2">sync</span>
        <p className="text-sm font-semibold text-[#131b2e]">Carregando configurações da empresa...</p>
      </div>
    );
  }

  // Quick preset colors
  const colorPresets = [
    { name: 'Roxo Bella Vita', hex: '#7c3aed' },
    { name: 'Âmbar Dom Camilo', hex: '#b45309' },
    { name: 'Esmeralda', hex: '#059669' },
    { name: 'Azul Real', hex: '#2563eb' },
    { name: 'Rosa Coral', hex: '#e11d48' },
    { name: 'Preto Carbono', hex: '#18181b' },
  ];

  const toggleWorkDay = (day: string) => {
    setWorkDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    setSlug(generateSlugFromName(nextName));
  };

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      onTriggerToast('Formato inválido. Envie uma imagem PNG, JPG ou WEBP.');
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      onTriggerToast('A imagem deve ter no máximo 5 MB.');
      e.target.value = '';
      return;
    }

    setIsUploadingLogo(true);
    try {
      const optimizedDataUrl = await resizeLogoFileToDataUrl(file);
      setLogo(optimizedDataUrl);
      onTriggerToast('Logo carregada! Clique em "Salvar Alterações" para gravar no banco.');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao processar a imagem da logo.');
    } finally {
      setIsUploadingLogo(false);
      e.target.value = '';
    }
  };

  const persistTenantWithUniqueSlug = async (
    payload: Parameters<typeof updateTenant>[1]
  ) => {
    const baseSlug = generateSlugFromName(payload.name || name);
    try {
      await updateTenant(activeTenant.id, { ...payload, slug: baseSlug });
      setSlug(baseSlug);
    } catch (err: any) {
      const errMsg = String(err?.message || '').toLowerCase();
      const isSlugConflict =
        err?.code === '23505' || errMsg.includes('duplicate') || errMsg.includes('slug');
      if (isSlugConflict) {
        const fallbackSlug = `${baseSlug}-${activeTenant.id.slice(0, 4).toLowerCase()}`;
        await updateTenant(activeTenant.id, { ...payload, slug: fallbackSlug });
        setSlug(fallbackSlug);
        return;
      }
      throw err;
    }
  };

  const handleSaveGeneral = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    try {
      const updatedSettings = {
        ...activeTenant.settings,
        primaryColor,
      };
      await persistTenantWithUniqueSlug({
        name: name.trim(),
        ownerPhone: phone,
        ownerEmail: email,
        address,
        logo,
        settings: updatedSettings,
      });
      onTriggerToast('Informações, link automático e logo salvos no banco com sucesso!');
    } catch (err: any) {
      console.error(err);
      onTriggerToast(err?.message || 'Erro ao salvar alterações.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAgenda = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    try {
      if (agendaScope === 'unit') {
        const updatedSettings = {
          ...activeTenant.settings,
          businessHours: {
            open: openTime,
            close: closeTime,
          },
          intervalMinutes: Number(intervalMinutes),
          minAdvanceHours: Number(minAdvanceHours),
          workDays,
          defaultPricingMode,
          defaultConsultationModalities,
          defaultMeetingUrl: defaultMeetingUrl.trim(),
        };
        await updateTenant(activeTenant.id, {
          settings: updatedSettings,
        });
        onTriggerToast('Parâmetros operacionais da agenda da unidade atualizados com sucesso!');
      } else {
        const prof = professionals.find((p) => p.id === agendaScope);
        const existingSchedules = { ...(activeTenant.settings?.professionalSchedules || {}) };

        if (profUseCustomSchedule) {
          const scheduleData = {
            useCustomSchedule: true,
            workDays: profWorkDays,
            open: profOpenTime,
            close: profCloseTime,
            lunchStart: profLunchStart,
            lunchEnd: profLunchEnd,
            intervalMinutes: Number(profIntervalMinutes) || 15,
            minAdvanceHours: Number(profMinAdvanceHours) || 0,
          };
          existingSchedules[agendaScope] = scheduleData;
          if (prof?.name) existingSchedules[prof.name] = scheduleData;
        } else {
          delete existingSchedules[agendaScope];
          if (prof?.name) delete existingSchedules[prof.name];
        }

        await updateTenant(activeTenant.id, {
          settings: {
            ...activeTenant.settings,
            professionalSchedules: existingSchedules,
          },
        });
        onTriggerToast(
          profUseCustomSchedule
            ? `Agenda personalizada de ${prof?.name || 'profissional'} salva com sucesso!`
            : `${prof?.name || 'Profissional'} voltou a usar a agenda padrão da unidade.`
        );
      }
    } catch (err) {
      console.error(err);
      onTriggerToast('Erro ao salvar regras de agenda.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveNotifications = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    try {
      const updatedSettings = {
        ...activeTenant.settings,
        notifications: {
          reminder24h,
          reminder2h,
          npsReview,
          reactivationAlert,
        },
      };
      await updateTenant(activeTenant.id, {
        settings: updatedSettings,
      });
      onTriggerToast('Regras de notificações do WhatsApp salvas com sucesso!');
    } catch (err) {
      console.error(err);
      onTriggerToast('Erro ao salvar notificações.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveIntegrations = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    try {
      if (pixScope === 'unit') {
        const clampedPct = Math.min(100, Math.max(1, Number(signalPercentage) || 30));
        const updatedSettings = {
          ...activeTenant.settings,
          pixKey: pixKey.trim(),
          depositPixKey: pixKey.trim(),
          allowSignalBooking: requireSignal,
          depositType: 'percentage' as const,
          depositPercentage: clampedPct,
        };
        await updateTenant(activeTenant.id, {
          settings: updatedSettings,
        });
        setSignalPercentage(clampedPct);
        onTriggerToast('Integrações e percentual de sinal Pix da unidade salvos no banco com sucesso!');
      } else {
        const prof = professionals.find((p) => p.id === pixScope);
        const clampedProfPct = Math.min(100, Math.max(1, Number(profSignalPercentage) || 30));
        const existingPix = { ...(activeTenant.settings?.professionalPixSettings || {}) };

        if (profUseCustomPix) {
          existingPix[pixScope] = {
            useCustomPix: true,
            pixKeyType: profPixKeyType,
            pixKey: profPixKey.trim(),
            merchantName: profPixMerchantName.trim() || prof?.name || activeTenant.name,
            allowSignalBooking: profRequireSignal,
            depositPercentage: clampedProfPct,
          };
        } else {
          delete existingPix[pixScope];
        }

        await updateTenant(activeTenant.id, {
          settings: {
            ...activeTenant.settings,
            professionalPixSettings: existingPix,
          },
        });
        setProfSignalPercentage(clampedProfPct);
        onTriggerToast(
          profUseCustomPix
            ? `Chave PIX e sinal personalizados de ${prof?.name || 'profissional'} salvos com sucesso!`
            : `${prof?.name || 'Profissional'} voltou a usar o PIX padrão da unidade.`
        );
      }
    } catch (err: any) {
      console.error(err);
      onTriggerToast(err?.message || 'Erro ao salvar integrações.');
    } finally {
      setIsSaving(false);
    }
  };

  // Top header button saves all settings across all forms
  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      const clampedPct = Math.min(100, Math.max(1, Number(signalPercentage) || 30));
      const updatedSettings = {
        ...activeTenant.settings,
        primaryColor,
        businessHours: {
          open: openTime,
          close: closeTime,
        },
        intervalMinutes: Number(intervalMinutes),
        minAdvanceHours: Number(minAdvanceHours),
        workDays,
        notifications: {
          reminder24h,
          reminder2h,
          npsReview,
          reactivationAlert,
        },
        pixKey: pixKey.trim(),
        depositPixKey: pixKey.trim(),
        allowSignalBooking: requireSignal,
        depositType: 'percentage' as const,
        depositPercentage: clampedPct,
      };
      await persistTenantWithUniqueSlug({
        name: name.trim(),
        ownerPhone: phone,
        ownerEmail: email,
        address,
        logo,
        settings: updatedSettings,
      });
      onTriggerToast('Todas as configurações foram salvas com sucesso!');
    } catch (err: any) {
      console.error(err);
      onTriggerToast(err?.message || 'Erro ao salvar configurações.');
    } finally {
      setIsSaving(false);
    }
  };

  const effectiveSlug = slug || activeTenant.slug;
  const bookingUrl = `${window.location.origin}/agendar/${effectiveSlug}`;
  const portalUrl = `${window.location.origin}/portal/${effectiveSlug}`;

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    onTriggerToast(`${label} copiado para a área de transferência!`);
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#7c3aed] text-2xl">settings</span>
            <h1 className="text-xl font-bold text-[#131b2e]">Configurações da Unidade</h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-purple-100 text-[#7c3aed] capitalize">
              {activeTenant.type} • Plano {activeTenant.plan}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#4a4455] mt-1">
            Gerencie os parâmetros operacionais, regras de agenda e integrações de <b>{activeTenant.name}</b>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:bg-[#6b2fd8] transition-all shadow-sm disabled:opacity-50 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[1.125rem]">save</span>
            {isSaving ? 'Salvando...' : 'Salvar Alterações'}
          </button>
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="w-full flex border-b border-[#e2e8f0] gap-4 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('geral')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'geral'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">storefront</span>
          Dados da Empresa
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('agenda')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'agenda'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">calendar_month</span>
          Regras da Agenda
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('notificacoes')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'notificacoes'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">notifications_active</span>
          Lembretes WhatsApp
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('integracoes')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'integracoes'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">integration_instructions</span>
          PIX & Integrações
        </button>

        {canManageTeamUsers && (
          <button
            type="button"
            onClick={() => setActiveTab('usuarios')}
            className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'usuarios'
                ? 'border-[#7c3aed] text-[#7c3aed]'
                : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
            }`}
          >
            <span className="material-symbols-outlined text-[1.125rem]">manage_accounts</span>
            Usuários & Permissões
          </button>
        )}
      </div>

      {/* ======================================================== */}
      {/* ABA 1: DADOS DA EMPRESA & WHITE LABEL                    */}
      {/* ======================================================== */}
      {activeTab === 'geral' && (
        <form onSubmit={handleSaveGeneral} className="w-full bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-6">
          <div>
            <h3 className="text-base font-bold text-[#131b2e]">Identificação do Estabelecimento & Marca White Label</h3>
            <p className="text-xs text-[#7b7487]">Personalize logotipo, cor da marca e dados operacionais da sua empresa.</p>
          </div>

          {/* Links White Label do Estabelecimento */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-100 space-y-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-purple-600 text-lg">link</span>
              <h4 className="text-xs font-bold uppercase tracking-wider text-purple-900">Seus Links Exclusivos para Clientes</h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-white p-3 rounded-xl border border-purple-100 flex items-center justify-between shadow-xs">
                <div className="min-w-0 flex-1 pr-2">
                  <p className="text-[0.6875rem] font-bold text-slate-500 uppercase">Agendamento Online Rápido</p>
                  <p className="text-xs font-mono font-medium text-slate-900 truncate">{bookingUrl}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(bookingUrl, 'Link de agendamento')}
                    className="p-1.5 rounded-lg text-purple-700 bg-purple-50 hover:bg-purple-100 text-xs font-semibold cursor-pointer"
                    title="Copiar Link"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]">content_copy</span>
                  </button>
                  <a
                    href={`/agendar/${activeTenant.slug || effectiveSlug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                    title="Abrir página"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]">open_in_new</span>
                  </a>
                </div>
              </div>

              <div className="bg-white p-3 rounded-xl border border-purple-100 flex items-center justify-between shadow-xs">
                <div className="min-w-0 flex-1 pr-2">
                  <p className="text-[0.6875rem] font-bold text-slate-500 uppercase">Portal do Cliente White Label</p>
                  <p className="text-xs font-mono font-medium text-slate-900 truncate">{portalUrl}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(portalUrl, 'Link do portal do cliente')}
                    className="p-1.5 rounded-lg text-purple-700 bg-purple-50 hover:bg-purple-100 text-xs font-semibold cursor-pointer"
                    title="Copiar Link"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]">content_copy</span>
                  </button>
                  <a
                    href={`/portal/${activeTenant.slug || effectiveSlug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                    title="Abrir portal"
                  >
                    <span className="material-symbols-outlined text-[1.125rem]">open_in_new</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">Nome Fantasia da Unidade</label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1 flex items-center gap-1.5">
                <span>Slug do Link (gerado automaticamente)</span>
                <span className="material-symbols-outlined text-xs text-slate-400" title="Gerado automaticamente pelo Nome Fantasia">
                  lock
                </span>
              </label>
              <div className="flex items-center">
                <span className="px-3 py-2.5 bg-slate-100 border border-r-0 border-[#eaedff] rounded-l-xl text-xs text-slate-500 font-mono">
                  /agendar/
                </span>
                <input
                  type="text"
                  value={slug}
                  readOnly
                  tabIndex={-1}
                  className="flex-1 px-3.5 py-2.5 rounded-r-xl border border-[#eaedff] bg-slate-50 text-slate-600 text-sm font-mono cursor-not-allowed select-all focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-[#7b7487] mt-1">
                Atualiza automaticamente conforme o Nome Fantasia para evitar erros na URL.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">Logotipo da Empresa</label>
              <div className="flex items-center gap-3 p-2.5 rounded-xl border border-[#eaedff] bg-[#f8f9ff]">
                {logo ? (
                  <img
                    src={logo}
                    alt="Logo da empresa"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-white shrink-0 shadow-2xs"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-white border border-dashed border-slate-300 text-slate-400 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[1.5rem]">image</span>
                  </div>
                )}

                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoFileSelected}
                  className="hidden"
                />

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isUploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-sm">upload</span>
                      {isUploadingLogo ? 'Processando...' : logo ? 'Trocar Logo' : 'Enviar Logo'}
                    </button>

                    {logo && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogo('');
                          onTriggerToast('Logo removida. Clique em "Salvar Alterações" para confirmar.');
                        }}
                        className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#7b7487] mt-1">
                    PNG, JPG ou WEBP (até 5 MB). Otimizado automaticamente.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">WhatsApp Oficial de Atendimento</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">E-mail Administrativo</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">Cor Primária do Tema White Label</label>
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="w-10 h-10 rounded-xl border border-gray-200 cursor-pointer p-0.5"
                  />
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm font-mono focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {colorPresets.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setPrimaryColor(preset.hex)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[0.6875rem] font-semibold transition-all cursor-pointer"
                      style={{
                        backgroundColor: primaryColor === preset.hex ? `${preset.hex}15` : '#fff',
                        borderColor: primaryColor === preset.hex ? preset.hex : '#e2e8f0',
                        color: primaryColor === preset.hex ? preset.hex : '#475569',
                      }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.hex }} />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-[#131b2e] mb-1">Endereço Completo</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#eaedff] flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-2"
            >
              {isSaving ? (
                <>
                  <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">save</span>
                  <span>Salvar Dados da Unidade</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Card de Contrato de Licenciamento & Termos Jurídicos */}
      {activeTab === 'geral' && (
        <div className="bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-purple-100 text-[#7c3aed] flex items-center justify-center font-bold shrink-0">
              <span className="material-symbols-outlined text-xl">gavel</span>
            </div>
            <div>
              <h4 className="text-sm font-bold text-[#131b2e]">Contrato de Licenciamento da Plataforma</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Consulte os termos legais de prestação de serviços tecnológicos e conformidade LGPD da sua unidade.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsContractModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#7c3aed] border border-purple-200 text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">visibility</span>
            <span>Visualizar Contrato Completo</span>
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* ABA 2: REGRAS DA AGENDA (UNIDADE OU POR PROFISSIONAL)    */}
      {/* ======================================================== */}
      {activeTab === 'agenda' && (
        <form onSubmit={handleSaveAgenda} className="w-full bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#131b2e]">Operação e Grade de Horários</h3>
              <p className="text-xs text-[#7b7487]">
                Defina a jornada padrão da unidade ou personalize horários individuais por profissional.
              </p>
            </div>
          </div>

          {/* Seletor: Padrão da Unidade vs Profissionais */}
          <div className="p-3 rounded-xl bg-[#f8f9ff] border border-[#eaedff] space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#630ed4] block">
              Configurar agenda para:
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAgendaScope('unit')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                  agendaScope === 'unit'
                    ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                    : 'bg-white text-[#131b2e] border-[#eaedff] hover:border-[#7c3aed]'
                }`}
              >
                <span className="material-symbols-outlined text-sm">storefront</span>
                Padrão da Unidade
              </button>

              {professionals.map((prof) => {
                const hasCustom = Boolean(
                  activeTenant.settings?.professionalSchedules?.[prof.id] &&
                    activeTenant.settings?.professionalSchedules?.[prof.id]?.useCustomSchedule !== false
                );
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => setAgendaScope(prof.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                      agendaScope === prof.id
                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                        : 'bg-white text-[#131b2e] border-[#eaedff] hover:border-[#7c3aed]'
                    }`}
                  >
                    <span>{prof.name}</span>
                    {hasCustom && (
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                          agendaScope === prof.id
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        Personalizada
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {agendaScope === 'unit' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Horário de Abertura</label>
                  <input
                    type="time"
                    value={openTime}
                    onChange={(e) => setOpenTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Horário de Fechamento</label>
                  <input
                    type="time"
                    value={closeTime}
                    onChange={(e) => setCloseTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Higienização / Intervalo (minutos)</label>
                  <select
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="0">Sem intervalo</option>
                    <option value="5">5 minutos</option>
                    <option value="10">10 minutos</option>
                    <option value="15">15 minutos (Recomendado)</option>
                    <option value="20">20 minutos</option>
                    <option value="30">30 minutos</option>
                    <option value="45">45 minutos</option>
                    <option value="60">60 minutos</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Antecedência Mínima para Agendar</label>
                  <select
                    value={minAdvanceHours}
                    onChange={(e) => setMinAdvanceHours(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="0">Imediato (Sem antecedência)</option>
                    <option value="1">1 hora antes</option>
                    <option value="2">2 horas antes</option>
                    <option value="3">3 horas antes</option>
                    <option value="4">4 horas antes</option>
                    <option value="6">6 horas antes</option>
                    <option value="12">12 horas antes</option>
                    <option value="24">24 horas antes</option>
                    <option value="48">48 horas antes</option>
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff] space-y-2">
                <h4 className="text-xs font-bold text-[#131b2e]">Dias de Atendimento na Semana (Clique para ativar/desativar)</h4>
                <div className="flex flex-wrap gap-2 pt-1">
                  {ALL_WEEK_DAYS.map((day) => {
                    const isActive = workDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleWorkDay(day)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                          isActive
                            ? 'bg-[#f2f3ff] text-[#7c3aed] border-purple-200 shadow-xs'
                            : 'bg-gray-100 text-gray-400 border-gray-200 hover:bg-gray-200'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[1rem]">
                          {isActive ? 'check' : 'close'}
                        </span>
                        {day} {!isActive && '(Fechado)'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Modelo de Venda no Agendamento Online: Preço Visível vs Sob Consulta / Avaliação */}
              <div className="p-4 rounded-xl bg-purple-50/50 border border-purple-200/80 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-[#131b2e] flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[#7c3aed] text-base">sell</span>
                    Modelo de Venda no Agendamento Online (Padrão da Unidade)
                  </h4>
                  <p className="text-[11px] text-[#4a4455] mt-0.5">
                    Escolha se seus serviços exibem o preço fixo ou se funcionam por consulta de avaliação/orçamento (você também pode personalizar individualmente em cada serviço).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDefaultPricingMode('fixed')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      defaultPricingMode === 'fixed'
                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                        : 'bg-white text-[#131b2e] border-[#eaedff] hover:border-[#7c3aed]'
                    }`}
                  >
                    <p className="text-xs font-bold">Preço Visível (Agendamento Direto)</p>
                    <p className={`text-[11px] mt-0.5 ${defaultPricingMode === 'fixed' ? 'text-purple-100' : 'text-[#7b7487]'}`}>
                      Ideal para barbearias e salões com tabela fixa de preços.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDefaultPricingMode('consultation')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      defaultPricingMode === 'consultation'
                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                        : 'bg-white text-[#131b2e] border-[#eaedff] hover:border-[#7c3aed]'
                    }`}
                  >
                    <p className="text-xs font-bold">Venda Consultiva (Sob Consulta / Avaliação)</p>
                    <p className={`text-[11px] mt-0.5 ${defaultPricingMode === 'consultation' ? 'text-purple-100' : 'text-[#7b7487]'}`}>
                      Oculta preços e agenda avaliação Presencial ou Online (Meet) para passar o orçamento.
                    </p>
                  </button>
                </div>

                {defaultPricingMode === 'consultation' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-purple-200/60">
                    <div>
                      <span className="text-xs font-bold text-[#131b2e] block mb-1.5">
                        Modalidades padrão aceitas:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(['presencial', 'online'] as BookingModality[]).map((mod) => {
                          const active = defaultConsultationModalities.includes(mod);
                          return (
                            <button
                              key={mod}
                              type="button"
                              onClick={() =>
                                setDefaultConsultationModalities((prev) =>
                                  prev.includes(mod)
                                    ? prev.length > 1
                                      ? prev.filter((m) => m !== mod)
                                      : prev
                                    : [...prev, mod]
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                                active
                                  ? 'bg-white text-[#630ed4] border-purple-300 shadow-2xs'
                                  : 'bg-slate-100 text-slate-400 border-slate-200'
                              }`}
                            >
                              <span className="material-symbols-outlined text-sm">
                                {mod === 'online' ? 'videocam' : 'storefront'}
                              </span>
                              {mod === 'online' ? 'Online (Google Meet)' : 'Presencial'}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">
                        Link Padrão da Sala Google Meet (Opcional)
                      </label>
                      <input
                        type="url"
                        value={defaultMeetingUrl}
                        onChange={(e) => setDefaultMeetingUrl(e.target.value)}
                        placeholder="https://meet.google.com/xxx-xxxx-xxx"
                        className="w-full px-3.5 py-2 rounded-xl border border-[#eaedff] bg-white text-xs focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between p-4 rounded-xl bg-purple-50/70 border border-purple-200">
                <div>
                  <p className="text-sm font-bold text-[#131b2e]">
                    Usar agenda personalizada para {professionals.find((p) => p.id === agendaScope)?.name}
                  </p>
                  <p className="text-xs text-[#4a4455]">
                    Quando desativado, este profissional segue automaticamente os dias e horários padrão da unidade.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={profUseCustomSchedule}
                    onChange={(e) => setProfUseCustomSchedule(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7c3aed]"></div>
                </label>
              </div>

              {profUseCustomSchedule && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Abertura do Profissional</label>
                      <input
                        type="time"
                        value={profOpenTime}
                        onChange={(e) => setProfOpenTime(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Fechamento do Profissional</label>
                      <input
                        type="time"
                        value={profCloseTime}
                        onChange={(e) => setProfCloseTime(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Intervalo entre consultas</label>
                      <select
                        value={profIntervalMinutes}
                        onChange={(e) => setProfIntervalMinutes(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      >
                        <option value="0">Sem intervalo</option>
                        <option value="10">10 minutos</option>
                        <option value="15">15 minutos</option>
                        <option value="20">20 minutos</option>
                        <option value="30">30 minutos</option>
                        <option value="45">45 minutos</option>
                        <option value="60">60 minutos</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Início do Almoço / Pausa</label>
                      <input
                        type="time"
                        value={profLunchStart}
                        onChange={(e) => setProfLunchStart(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Fim do Almoço / Pausa</label>
                      <input
                        type="time"
                        value={profLunchEnd}
                        onChange={(e) => setProfLunchEnd(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Antecedência Mínima</label>
                      <select
                        value={profMinAdvanceHours}
                        onChange={(e) => setProfMinAdvanceHours(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      >
                        <option value="0">Imediato</option>
                        <option value="1">1 hora antes</option>
                        <option value="2">2 horas antes</option>
                        <option value="4">4 horas antes</option>
                        <option value="12">12 horas antes</option>
                        <option value="24">24 horas antes</option>
                      </select>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff] space-y-2">
                    <h4 className="text-xs font-bold text-[#131b2e]">Dias de Atendimento deste Profissional</h4>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ALL_WEEK_DAYS.map((day) => {
                        const isActive = profWorkDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() =>
                              setProfWorkDays((prev) =>
                                prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                              isActive
                                ? 'bg-[#f2f3ff] text-[#7c3aed] border-purple-200 shadow-xs'
                                : 'bg-gray-100 text-gray-400 border-gray-200 hover:bg-gray-200'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[1rem]">
                              {isActive ? 'check' : 'close'}
                            </span>
                            {day} {!isActive && '(Folga)'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-[#eaedff] flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-2"
            >
              {isSaving ? (
                <>
                  <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">save</span>
                  <span>Salvar Regras de Agenda</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* ======================================================== */}
      {/* ABA 3: LEMBRETES WHATSAPP                                */}
      {/* ======================================================== */}
      {activeTab === 'notificacoes' && (
        <form onSubmit={handleSaveNotifications} className="w-full bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-5">
          <div>
            <h3 className="text-base font-bold text-[#131b2e]">Automações e Lembretes via WhatsApp</h3>
            <p className="text-xs text-[#7b7487]">Reduza faltas e fidelize clientes com disparos automáticos.</p>
          </div>

          <div className="space-y-3.5">
            <div className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
              <div>
                <p className="text-sm font-bold text-[#131b2e]">Lembrete de Véspera (24h antes)</p>
                <p className="text-xs text-[#7b7487]">Pergunta se o cliente confirma ou precisa remarcar com 1 clique</p>
              </div>
              <input
                type="checkbox"
                checked={reminder24h}
                onChange={(e) => setReminder24h(e.target.checked)}
                className="w-4 h-4 text-[#7c3aed] rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
              <div>
                <p className="text-sm font-bold text-[#131b2e]">Lembrete de Turno (2h antes)</p>
                <p className="text-xs text-[#7b7487]">Envia rota GPS do Google Maps e orientações de chegada</p>
              </div>
              <input
                type="checkbox"
                checked={reminder2h}
                onChange={(e) => setReminder2h(e.target.checked)}
                className="w-4 h-4 text-[#7c3aed] rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
              <div>
                <p className="text-sm font-bold text-[#131b2e]">Pesquisa de Satisfação NPS (Pós-atendimento)</p>
                <p className="text-xs text-[#7b7487]">Disparada 1h após a consulta ser concluída no sistema</p>
              </div>
              <input
                type="checkbox"
                checked={npsReview}
                onChange={(e) => setNpsReview(e.target.checked)}
                className="w-4 h-4 text-[#7c3aed] rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
              <div>
                <p className="text-sm font-bold text-[#131b2e]">Alerta de Reativação (+30 dias sem retorno)</p>
                <p className="text-xs text-[#7b7487]">Dispara condição especial de retorno para resgatar o cliente</p>
              </div>
              <input
                type="checkbox"
                checked={reactivationAlert}
                onChange={(e) => setReactivationAlert(e.target.checked)}
                className="w-4 h-4 text-[#7c3aed] rounded cursor-pointer"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#eaedff] flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-2"
            >
              {isSaving ? (
                <>
                  <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">save</span>
                  <span>Salvar Regras de Notificação</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* ======================================================== */}
      {/* ABA 4: PIX & INTEGRAÇÕES (UNIDADE OU POR PROFISSIONAL)   */}
      {/* ======================================================== */}
      {activeTab === 'integracoes' && (
        <form onSubmit={handleSaveIntegrations} className="w-full bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-6">
          <div>
            <h3 className="text-base font-bold text-[#131b2e]">Meios de Pagamento & Conexões</h3>
            <p className="text-xs text-[#7b7487]">
              Configure o Pix principal da unidade ou defina chave Pix e percentual de sinal exclusivos por profissional.
            </p>
          </div>

          {/* Seletor: PIX Padrão da Unidade vs Profissionais */}
          <div className="p-3 rounded-xl bg-[#f8f9ff] border border-[#eaedff] space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#630ed4] block">
              Configurar PIX e sinal para:
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPixScope('unit')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                  pixScope === 'unit'
                    ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                    : 'bg-white text-[#131b2e] border-[#eaedff] hover:border-[#7c3aed]'
                }`}
              >
                <span className="material-symbols-outlined text-sm">storefront</span>
                Padrão da Unidade
              </button>

              {professionals.map((prof) => {
                const hasCustomPix = Boolean(
                  activeTenant.settings?.professionalPixSettings?.[prof.id]?.useCustomPix
                );
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => setPixScope(prof.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                      pixScope === prof.id
                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                        : 'bg-white text-[#131b2e] border-[#eaedff] hover:border-[#7c3aed]'
                    }`}
                  >
                    <span>{prof.name}</span>
                    {hasCustomPix && (
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                          pixScope === prof.id
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        PIX próprio
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {pixScope === 'unit' ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Chave Pix Principal da Unidade</label>
                  <input
                    type="text"
                    value={pixKey}
                    onChange={(e) => setPixKey(e.target.value)}
                    placeholder="pix@suaempresa.com.br ou CNPJ / Telefone"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm font-mono focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">
                    Sinal de Reserva (% sobre o valor do serviço)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      value={signalPercentage}
                      onChange={(e) => setSignalPercentage(Math.min(100, Math.max(0, Number(e.target.value))))}
                      min="1"
                      max="100"
                      step="1"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-[#eaedff] text-sm font-bold text-[#7c3aed] focus:outline-none focus:border-[#7c3aed]"
                    />
                    <span className="absolute right-3.5 text-sm font-extrabold text-[#7b7487]">%</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      {[20, 30, 50, 100].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setSignalPercentage(pct)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            signalPercentage === pct
                              ? 'bg-[#7c3aed] text-white border-[#7c3aed]'
                              : 'bg-[#f8f9fa] text-[#4a4455] border-[#eaedff] hover:border-[#7c3aed]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-[#7b7487]">
                      Ex.: em R$ 100,00 → sinal de <strong className="text-[#131b2e]">R$ {((100 * (Number(signalPercentage) || 0)) / 100).toFixed(2).replace('.', ',')}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                <div>
                  <p className="text-sm font-bold text-[#131b2e]">Exigir Sinal Pix no Agendamento Online</p>
                  <p className="text-xs text-[#7b7487]">O horário só é confirmado após a confirmação do sinal via Pix</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireSignal}
                    onChange={(e) => setRequireSignal(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7c3aed]"></div>
                </label>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between p-4 rounded-xl bg-purple-50/70 border border-purple-200">
                <div>
                  <p className="text-sm font-bold text-[#131b2e]">
                    Usar chave PIX e sinal próprios para {professionals.find((p) => p.id === pixScope)?.name}
                  </p>
                  <p className="text-xs text-[#4a4455]">
                    Quando ativado, os agendamentos online com este profissional gerarão o QR Code usando a chave Pix dele.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={profUseCustomPix}
                    onChange={(e) => setProfUseCustomPix(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7c3aed]"></div>
                </label>
              </div>

              {profUseCustomPix && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Tipo da Chave Pix</label>
                      <select
                        value={profPixKeyType}
                        onChange={(e) => setProfPixKeyType(e.target.value as any)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed] bg-white"
                      >
                        <option value="telefone">Telefone</option>
                        <option value="cpf">CPF</option>
                        <option value="cnpj">CNPJ</option>
                        <option value="email">E-mail</option>
                        <option value="aleatoria">Chave Aleatória</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Chave Pix do Profissional *</label>
                      <input
                        type="text"
                        required={profUseCustomPix}
                        value={profPixKey}
                        onChange={(e) => setProfPixKey(e.target.value)}
                        placeholder="Informe a chave Pix deste profissional"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm font-mono focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">Nome do Titular (Recebedor)</label>
                      <input
                        type="text"
                        value={profPixMerchantName}
                        onChange={(e) => setProfPixMerchantName(e.target.value)}
                        placeholder="Nome exibido no QR Code Pix"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
                    <div className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                      <div>
                        <p className="text-sm font-bold text-[#131b2e]">Exigir Sinal Pix para este profissional</p>
                        <p className="text-xs text-[#7b7487]">Aplica-se no agendamento online ao selecionar este especialista</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={profRequireSignal}
                          onChange={(e) => setProfRequireSignal(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7c3aed]"></div>
                      </label>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#131b2e] mb-1">
                        Sinal de Reserva (% sobre o valor do serviço)
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          value={profSignalPercentage}
                          onChange={(e) => setProfSignalPercentage(Math.min(100, Math.max(0, Number(e.target.value))))}
                          min="1"
                          max="100"
                          step="1"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-[#eaedff] text-sm font-bold text-[#7c3aed] focus:outline-none focus:border-[#7c3aed]"
                        />
                        <span className="absolute right-3.5 text-sm font-extrabold text-[#7b7487]">%</span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-2">
                        {[20, 30, 50, 100].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setProfSignalPercentage(pct)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              profSignalPercentage === pct
                                ? 'bg-[#7c3aed] text-white border-[#7c3aed]'
                                : 'bg-[#f8f9fa] text-[#4a4455] border-[#eaedff] hover:border-[#7c3aed]'
                            }`}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200 text-xs text-purple-900 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-purple-600">account_balance_wallet</span>
              <span>
                Para configurar gateways automatizados da empresa (<strong>Mercado Pago, Asaas, EFI Pay, Stripe e Webhooks</strong>), use a tela completa de <strong>Gateway Pix & Pagamentos</strong>.
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-[#eaedff] flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-2"
            >
              {isSaving ? (
                <>
                  <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">save</span>
                  <span>Salvar Configurações de Pagamento</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* ABA 5: USUÁRIOS & PERMISSÕES DA EMPRESA */}
      {activeTab === 'usuarios' && canManageTeamUsers && (
        <TeamUsersManager
          mode="tenant"
          tenantId={activeTenant.id}
          tenantName={activeTenant.name}
          theme="light"
          onNotify={(msg) => onTriggerToast(msg)}
        />
      )}

      {/* Modal de Contrato da Plataforma */}
      <ContractModal
        isOpen={isContractModalOpen}
        onClose={() => setIsContractModalOpen(false)}
        onAccept={() => setIsContractModalOpen(false)}
        clientInfo={{
          name: activeTenant.ownerName,
          businessName: activeTenant.name,
          email: activeTenant.ownerEmail,
          phone: activeTenant.ownerPhone,
        }}
      />
    </div>
  );
};
