import React, { useState, useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Appointment, BookingModality, ScreenType, ServiceItem, Professional, Client, Tenant, CustomForm } from '../types';
import { fetchServicesFromSupabase, fetchProfessionalsFromSupabase } from '../services/catalogService';
import { fetchTenantBySlugFromSupabase } from '../services/tenantService';
import { useTenant } from '../context/TenantContext';
import { createClientInSupabase } from '../services/clientService';
import {
  createAppointmentInSupabase,
  fetchBusySlotsFromSupabase,
  createBookingPaymentInSupabase,
} from '../services/appointmentService';
import { generatePixCopiaECola, getPixQrCodeImageUrl } from '../services/pixGeneratorService';
import { getTenantCustomForms, saveFormSubmission } from '../services/formService';
import { supabase } from '../lib/supabase';

interface PublicBookingViewProps {
  tenant?: Tenant;
  appointments?: Appointment[];
  services?: ServiceItem[];
  professionals?: Professional[];
  clients?: Client[];
  onAddAppointment: (newApt: Appointment) => void;
  onNavigate?: (screen: ScreenType) => void;
  onTriggerToast: (msg: string) => void;
  initialViewMode?: 'gestao' | 'preview-cliente';
  isPublic?: boolean;
}

export const PublicBookingView: React.FC<PublicBookingViewProps> = ({
  tenant,
  appointments = [],
  services: initialServices = [],
  professionals: initialProfessionals = [],
  clients = [],
  onAddAppointment,
  onNavigate,
  onTriggerToast,
  initialViewMode = 'gestao',
  isPublic = false,
}) => {
  const { slug: urlSlug } = useParams<{ slug?: string }>();
  const { activeTenant, updateTenant, isLoadingTenants } = useTenant();
  const [slugTenant, setSlugTenant] = useState<Tenant | null>(null);
  const [isLoadingSlugTenant, setIsLoadingSlugTenant] = useState<boolean>(Boolean(!tenant && urlSlug));

  useEffect(() => {
    let isMounted = true;
    if (tenant || !urlSlug) {
      setSlugTenant(null);
      setIsLoadingSlugTenant(false);
      return;
    }

    setIsLoadingSlugTenant(true);
    fetchTenantBySlugFromSupabase(urlSlug)
      .then((found) => {
        if (isMounted) setSlugTenant(found);
      })
      .catch((err) => {
        console.warn('Erro ao resolver estabelecimento pelo slug:', err);
        if (isMounted) setSlugTenant(null);
      })
      .finally(() => {
        if (isMounted) setIsLoadingSlugTenant(false);
      });

    return () => {
      isMounted = false;
    };
  }, [tenant, urlSlug]);

  const effectiveTenant: Tenant | null = tenant || slugTenant || activeTenant;

  const [loadedServices, setLoadedServices] = useState<ServiceItem[]>(initialServices);
  const [loadedProfessionals, setLoadedProfessionals] = useState<Professional[]>(initialProfessionals);
  const [internalAppointments, setInternalAppointments] = useState<Appointment[]>(appointments);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);

  // Notificação flutuante visual na tela
  const [localToast, setLocalToast] = useState<{ message: string; type?: 'error' | 'success' | 'info' } | null>(null);

  const triggerToast = (msg: string, type: 'error' | 'success' | 'info' = 'error') => {
    setLocalToast({ message: msg, type });
    if (typeof onTriggerToast === 'function') {
      try {
        onTriggerToast(msg);
      } catch (e) {}
    }
  };

  useEffect(() => {
    if (localToast) {
      const timer = setTimeout(() => setLocalToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [localToast]);

  // Sync / fetch tenant services, professionals and appointments from Supabase
  useEffect(() => {
    let isMounted = true;
    const tenantId = effectiveTenant?.id;
    const slugOrName = effectiveTenant?.slug || effectiveTenant?.name;

    if (!tenantId) {
      setLoadedServices(initialServices);
      setLoadedProfessionals(initialProfessionals);
      setInternalAppointments(appointments);
      setIsLoadingCatalog(false);
      return;
    }

    const needsServicesFetch = !initialServices || initialServices.length === 0;
    const needsProfessionalsFetch = !initialProfessionals || initialProfessionals.length === 0;
    const needsAppointmentsFetch = !appointments || appointments.length === 0;

    if (!needsServicesFetch) setLoadedServices(initialServices);
    if (!needsProfessionalsFetch) setLoadedProfessionals(initialProfessionals);
    if (!needsAppointmentsFetch) setInternalAppointments(appointments);

    if (!needsServicesFetch && !needsProfessionalsFetch && !needsAppointmentsFetch) {
      setIsLoadingCatalog(false);
      return;
    }

    setIsLoadingCatalog(true);

    Promise.all([
      needsServicesFetch
        ? fetchServicesFromSupabase(tenantId, slugOrName).catch(() => [])
        : Promise.resolve(initialServices),
      needsProfessionalsFetch
        ? fetchProfessionalsFromSupabase(tenantId, slugOrName).catch(() => [])
        : Promise.resolve(initialProfessionals),
      needsAppointmentsFetch
        ? fetchBusySlotsFromSupabase(tenantId).catch(() => [])
        : Promise.resolve(appointments),
    ])
      .then(([srvs, profs, apts]) => {
        if (!isMounted) return;
        if (needsServicesFetch) setLoadedServices(srvs || []);
        if (needsProfessionalsFetch) setLoadedProfessionals(profs || []);
        if (needsAppointmentsFetch) setInternalAppointments(apts || []);
      })
      .finally(() => {
        if (isMounted) setIsLoadingCatalog(false);
      });

    return () => {
      isMounted = false;
    };
  }, [effectiveTenant?.id, effectiveTenant?.slug, effectiveTenant?.name, initialServices, initialProfessionals, appointments]);

  const displayServices: ServiceItem[] = loadedServices;
  const displayProfessionals: Professional[] = loadedProfessionals;

  // Visualização: 'gestao' (Painel do Link & QR Code) ou 'preview-cliente' (Experiência do Cliente)
  const [viewMode, setViewMode] = useState<'gestao' | 'preview-cliente'>(
    isPublic ? 'preview-cliente' : initialViewMode
  );

  const storageKeyPrefix = useMemo(
    () => `pb_${effectiveTenant?.slug || effectiveTenant?.id || 'default'}`,
    [effectiveTenant?.slug, effectiveTenant?.id]
  );

  // Wizard Steps: 1 (Serviço) -> 2 (Profissional) -> 3 (Data & Hora) -> 4 (Identificação / Cadastro) -> 5 (Sucesso)
  const [currentStep, setCurrentStep] = useState<number>(() => {
    try {
      const saved = sessionStorage.getItem(`pb_step_${effectiveTenant?.slug || 'default'}`);
      const num = Number(saved);
      if (num >= 1 && num <= 4) return num;
    } catch (e) {}
    return 1;
  });

  // Salva o passo corrente na sessão
  useEffect(() => {
    try {
      if (currentStep < 5) {
        sessionStorage.setItem(`pb_step_${effectiveTenant?.slug || 'default'}`, String(currentStep));
      } else {
        sessionStorage.removeItem(`pb_step_${effectiveTenant?.slug || 'default'}`);
      }
    } catch (e) {}
  }, [currentStep, effectiveTenant?.slug]);

  // Seleções do cliente
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [selectedService, setSelectedService] = useState<any>(displayServices[0] || null);
  const [selectedProf, setSelectedProf] = useState<any>('any');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedTime, setSelectedTime] = useState<string>('15:30');

  useEffect(() => {
    if (!selectedService && displayServices.length > 0) {
      setSelectedService(displayServices[0]);
    }
  }, [displayServices, selectedService]);

  // Modo de Identificação do Cliente: 'novo-cadastro' ou 'ja-cliente'
  const [authMode, setAuthMode] = useState<'novo-cadastro' | 'ja-cliente'>('novo-cadastro');

  // Dados do cliente com persistência de sessão para não perder ao mudar de aba
  const [customerName, setCustomerName] = useState(() => {
    try {
      return sessionStorage.getItem(`${storageKeyPrefix}_name`) || '';
    } catch (e) {
      return '';
    }
  });

  const [customerPhone, setCustomerPhone] = useState(() => {
    try {
      return sessionStorage.getItem(`${storageKeyPrefix}_phone`) || '';
    } catch (e) {
      return '';
    }
  });

  const [customerEmail, setCustomerEmail] = useState(() => {
    try {
      return sessionStorage.getItem(`${storageKeyPrefix}_email`) || '';
    } catch (e) {
      return '';
    }
  });

  const [customerPassword, setCustomerPassword] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Formulários e Anamnese Vinculada ao Serviço
  const [tenantForms, setTenantForms] = useState<CustomForm[]>([]);
  const [formAnswers, setFormAnswers] = useState<Record<string, any>>(() => {
    try {
      const saved = sessionStorage.getItem(`${storageKeyPrefix}_answers`);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {};
  });

  // Salva respostas e dados de identificação continuamente na sessão
  useEffect(() => {
    try {
      sessionStorage.setItem(`${storageKeyPrefix}_name`, customerName);
      sessionStorage.setItem(`${storageKeyPrefix}_phone`, customerPhone);
      sessionStorage.setItem(`${storageKeyPrefix}_email`, customerEmail);
      sessionStorage.setItem(`${storageKeyPrefix}_answers`, JSON.stringify(formAnswers));
    } catch (e) {}
  }, [customerName, customerPhone, customerEmail, formAnswers, storageKeyPrefix]);

  useEffect(() => {
    if (effectiveTenant?.id) {
      getTenantCustomForms(effectiveTenant.id, displayServices).then((forms) => {
        setTenantForms(forms);
      });
    }
  }, [effectiveTenant?.id, displayServices]);

  // Formulários ativos vinculados ao serviço selecionado
  const linkedForms = useMemo(() => {
    if (!selectedService?.id || tenantForms.length === 0) return [];
    return tenantForms.filter((f) => f.active && f.linkedServiceIds?.includes(selectedService.id));
  }, [selectedService?.id, tenantForms]);
  const linkedForm = linkedForms[0] || null;

  // Agendamento confirmado
  const [confirmedBooking, setConfirmedBooking] = useState<{
    code: string;
    serviceName: string;
    profName: string;
    time: string;
    date: string;
    total: number;
    clientEmail?: string;
  } | null>(null);

  // Configurações do Tenant para o Link
  const [allowSignal, setAllowSignal] = useState(effectiveTenant?.settings?.allowSignalBooking ?? false);
  const [signalValue, setSignalValue] = useState<number>(effectiveTenant?.settings?.depositPercentage ?? 30);
  const [minAdvanceHours, setMinAdvanceHours] = useState(String(effectiveTenant?.settings?.minAdvanceHours ?? '2'));
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isDepositStepActive, setIsDepositStepActive] = useState(false);
  const [selectedModality, setSelectedModality] = useState<BookingModality>('presencial');

  const isServiceConsultative = (srv?: ServiceItem | null): boolean => {
    if (!srv) return false;
    if (srv.pricingMode === 'consultation') return true;
    if (srv.pricingMode === 'fixed') return false;
    return effectiveTenant?.settings?.defaultPricingMode === 'consultation';
  };

  const getServiceModalities = (srv?: ServiceItem | null): BookingModality[] => {
    if (srv?.consultationModalities && srv.consultationModalities.length > 0) {
      return srv.consultationModalities;
    }
    if (
      effectiveTenant?.settings?.defaultConsultationModalities &&
      effectiveTenant.settings.defaultConsultationModalities.length > 0
    ) {
      return effectiveTenant.settings.defaultConsultationModalities;
    }
    return ['presencial', 'online'];
  };

  const isSelectedServiceConsultative = isServiceConsultative(selectedService);
  const selectedServiceModalities = getServiceModalities(selectedService);

  useEffect(() => {
    if (isSelectedServiceConsultative && !selectedServiceModalities.includes(selectedModality)) {
      setSelectedModality(selectedServiceModalities[0] || 'presencial');
    } else if (!isSelectedServiceConsultative) {
      setSelectedModality('presencial');
    }
  }, [selectedService?.id, isSelectedServiceConsultative]);

  // Cálculo Dinâmico do Sinal (respeita PIX/Sinal personalizado do profissional e modo Sob Consulta)
  const customProfPix =
    selectedProf !== 'any' && selectedProf?.id
      ? effectiveTenant?.settings?.professionalPixSettings?.[selectedProf.id]
      : undefined;
  const hasCustomProfPix = Boolean(customProfPix?.useCustomPix);

  const effectiveAllowSignal = hasCustomProfPix
    ? customProfPix?.allowSignalBooking ?? allowSignal
    : allowSignal;
  const servicePrice = isSelectedServiceConsultative
    ? Number(selectedService?.consultationFee) || 0
    : Number(selectedService?.price) || 0;
  const depositType = hasCustomProfPix ? 'percentage' : effectiveTenant?.settings?.depositType || 'percentage';
  const depositPercentage = hasCustomProfPix
    ? customProfPix?.depositPercentage ?? effectiveTenant?.settings?.depositPercentage ?? 30
    : effectiveTenant?.settings?.depositPercentage ?? 30;
  const depositFixed = effectiveTenant?.settings?.depositFixedAmount ?? effectiveTenant?.settings?.signalAmount ?? 25;

  const calculatedDepositAmount = useMemo(() => {
    if (!effectiveAllowSignal) return 0;
    if (depositType === 'fixed') {
      return Math.min(servicePrice, Number(depositFixed) || 0);
    }
    return Math.round(((servicePrice * Number(depositPercentage)) / 100) * 100) / 100;
  }, [effectiveAllowSignal, depositType, depositPercentage, depositFixed, servicePrice]);

  const remainingAmount = Math.max(0, servicePrice - calculatedDepositAmount);

  // Pix Copia e Cola do Profissional (se personalizado) ou do Estabelecimento
  const depositPixKey =
    (hasCustomProfPix && customProfPix?.pixKey?.trim()) ||
    effectiveTenant?.settings?.depositPixKey ||
    effectiveTenant?.settings?.pixKey ||
    effectiveTenant?.ownerPhone ||
    '11999998888';
  const depositMerchantName =
    (hasCustomProfPix && customProfPix?.merchantName?.trim()) ||
    (hasCustomProfPix && selectedProf !== 'any' ? selectedProf?.name : undefined) ||
    effectiveTenant?.settings?.depositPixMerchantName ||
    effectiveTenant?.name ||
    'Estabelecimento';
  const depositMerchantCity = effectiveTenant?.settings?.depositPixMerchantCity || effectiveTenant?.address?.split('-')?.[1]?.trim() || 'BRASIL';
  const depositInstructions = effectiveTenant?.settings?.depositInstructions || 'O sinal garante a sua reserva exclusiva de horário e é abatido do valor total no momento do atendimento.';

  const depositPixPayload = useMemo(() => {
    if (calculatedDepositAmount <= 0 || !effectiveTenant?.id) return '';
    return generatePixCopiaECola({
      pixKey: depositPixKey,
      merchantName: depositMerchantName,
      merchantCity: depositMerchantCity,
      amount: calculatedDepositAmount,
      txId: `SIN${effectiveTenant.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
      description: `Sinal ${selectedService?.name || 'Servico'} ${depositMerchantName.slice(0, 15)}`,
    });
  }, [depositPixKey, depositMerchantName, depositMerchantCity, calculatedDepositAmount, selectedService?.name, effectiveTenant?.id]);

  const depositQrCodeUrl = useMemo(() => {
    if (!depositPixPayload) return '';
    return getPixQrCodeImageUrl(depositPixPayload);
  }, [depositPixPayload]);

  // Gateway do Estabelecimento e Formas de Pagamento do Sinal
  const configuredGateway = effectiveTenant?.settings?.depositGateway || 'pix_manual';
  const hasMpToken = Boolean(effectiveTenant?.settings?.depositMercadoPagoAccessToken?.trim());
  const [paymentMethodTab, setPaymentMethodTab] = useState<'cartao' | 'pix'>(
    configuredGateway === 'mercadopago' ? 'cartao' : 'pix'
  );

  // Formulário de Cartão de Crédito do Gateway
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardInstallments, setCardInstallments] = useState('1');
  const [isProcessingGateway, setIsProcessingGateway] = useState(false);

  useEffect(() => {
    if (configuredGateway === 'mercadopago') {
      setPaymentMethodTab('cartao');
    } else {
      setPaymentMethodTab('pix');
    }
  }, [configuredGateway]);

  useEffect(() => {
    if (effectiveTenant?.settings) {
      setAllowSignal(effectiveTenant.settings.allowSignalBooking ?? false);
      setSignalValue(effectiveTenant.settings.depositPercentage ?? 30);

      setMinAdvanceHours(String(effectiveTenant.settings.minAdvanceHours ?? '2'));
    }
  }, [effectiveTenant]);

  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://servicosagenda.com.br';
  const publicUrl = `${hostOrigin}/agendar/${effectiveTenant?.slug || 'empresa'}`;
  const portalUrl = `/portal/${effectiveTenant?.slug || 'empresa'}`;
  const primaryColor = effectiveTenant?.settings?.primaryColor || '#7c3aed';

  // Dynamic categories
  const categories = ['todos', ...Array.from(new Set(displayServices.map((s) => s.category).filter(Boolean)))];

  // Dynamic available days starting from today
  const availableDays = useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const dayLabel = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short' });
      const formattedDate = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
      const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        label: dayLabel,
        date: formattedDate,
        full: `${dayLabel}, ${formattedDate}`,
        isoDate,
        isToday: i === 0,
      };
    });
  }, []);

  const selectedDayObj = availableDays.find((d) => d.full === selectedDate) || availableDays[0];

  useEffect(() => {
    if (!selectedDate && availableDays.length > 0) {
      setSelectedDate(availableDays[0].full);
    }
  }, [availableDays, selectedDate]);

  // Dynamic available time slots based on professional or unit business hours, lunch breaks, and conflicts
  const availableSlots = useMemo(() => {
    const rawProfSchedule =
      selectedProf !== 'any' && selectedProf
        ? effectiveTenant?.settings?.professionalSchedules?.[selectedProf.id] ||
          effectiveTenant?.settings?.professionalSchedules?.[selectedProf.name]
        : undefined;
    const profSchedule =
      rawProfSchedule && rawProfSchedule.useCustomSchedule !== false ? rawProfSchedule : undefined;

    // Verifica se o dia da semana selecionado está liberado para o profissional (ou unidade)
    const activeWorkDays = profSchedule?.workDays || effectiveTenant?.settings?.workDays;
    if (selectedDayObj?.isoDate && Array.isArray(activeWorkDays) && activeWorkDays.length > 0) {
      const [y, m, d] = selectedDayObj.isoDate.split('-').map(Number);
      const dayOfWeek = new Date(y, m - 1, d).getDay();
      const weekdayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
      const targetDayName = weekdayNames[dayOfWeek];
      if (targetDayName && !activeWorkDays.includes(targetDayName)) {
        return [];
      }
    }

    const openTime = profSchedule?.open || effectiveTenant?.settings?.businessHours?.open || '08:00';
    const closeTime = profSchedule?.close || effectiveTenant?.settings?.businessHours?.close || '19:00';
    const intervalMinutes = Math.max(
      5,
      Number(profSchedule?.intervalMinutes || effectiveTenant?.settings?.intervalMinutes || 30)
    );

    const [openH, openM] = openTime.split(':').map(Number);
    const [closeH, closeM] = closeTime.split(':').map(Number);
    const openTotalMins = (openH || 8) * 60 + (openM || 0);
    const closeTotalMins = (closeH || 19) * 60 + (closeM || 0);

    let lunchStartMins: number | null = null;
    let lunchEndMins: number | null = null;
    if (profSchedule?.lunchStart && profSchedule?.lunchEnd) {
      const [lsH, lsM] = profSchedule.lunchStart.split(':').map(Number);
      const [leH, leM] = profSchedule.lunchEnd.split(':').map(Number);
      if (!Number.isNaN(lsH) && !Number.isNaN(leH)) {
        lunchStartMins = lsH * 60 + (lsM || 0);
        lunchEndMins = leH * 60 + (leM || 0);
      }
    }

    const rawSlots: string[] = [];
    for (let m = openTotalMins; m < closeTotalMins; m += intervalMinutes) {
      if (lunchStartMins !== null && lunchEndMins !== null && m >= lunchStartMins && m < lunchEndMins) {
        continue;
      }
      const h = Math.floor(m / 60);
      const min = m % 60;
      rawSlots.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
    }

    const now = new Date();
    const minAdvanceHoursNum = Number(
      profSchedule?.minAdvanceHours ?? effectiveTenant?.settings?.minAdvanceHours ?? minAdvanceHours ?? 2
    );
    const minBookingTimeMs = now.getTime() + minAdvanceHoursNum * 60 * 60 * 1000;
    const selectedProfName = selectedProf === 'any' ? null : selectedProf?.name;
    const serviceDuration = parseInt(selectedService?.duration?.replace(/\D/g, '') || '30', 10);

    return rawSlots.filter((slot) => {
      const [slotH, slotM] = slot.split(':').map(Number);
      const slotMinsTotal = slotH * 60 + slotM;

      // 1. Regra de Horário Passado e Antecedência Mínima
      if (selectedDayObj?.isoDate) {
        const [y, m, d] = selectedDayObj.isoDate.split('-').map(Number);
        const slotDate = new Date(y, m - 1, d, slotH, slotM, 0, 0);
        if (slotDate.getTime() < minBookingTimeMs) {
          return false;
        }
      } else if (selectedDayObj?.isToday) {
        if (slotMinsTotal <= (now.getHours() * 60 + now.getMinutes()) + minAdvanceHoursNum * 60) {
          return false;
        }
      }

      // 2. Regra de Agendamentos Existentes / Conflito de Horário:
      const slotStart = slotMinsTotal;
      const slotEnd = slotStart + serviceDuration;

      const conflictingAppointments = internalAppointments.filter((apt) => {
        if (apt.status === 'CANCELADO' || apt.status === 'NAO_COMPARECEU') return false;

        // Compara a data do agendamento
        const aptDateStr = apt.date ? apt.date.split('T')[0].trim() : '';
        const matchesDate =
          aptDateStr === selectedDayObj?.isoDate ||
          aptDateStr === selectedDayObj?.full;

        if (!matchesDate) return false;

        // Converte horário do agendamento
        const [aptH, aptM] = (apt.time || '09:00').split(':').map(Number);
        const aStart = (aptH || 0) * 60 + (aptM || 0);
        const aDuration = parseInt(apt.duration?.replace(/\D/g, '') || '30', 10);
        const aEnd = aStart + aDuration;

        // Checa sobreposição de horários
        const isOverlap = slotStart < aEnd && slotEnd > aStart;
        if (!isOverlap) return false;

        // Se profissional específico selecionado
        if (selectedProfName) {
          return apt.professional === selectedProfName;
        }

        return true;
      });

      if (selectedProfName) {
        // Se o profissional escolhido já tem agendamento sobreposto, horário indisponível
        if (conflictingAppointments.length > 0) return false;
      } else {
        // Se 'Qualquer Profissional', indisponível apenas se TODOS os profissionais estiverem ocupados
        const totalProfsCount = Math.max(displayProfessionals.length, 1);
        if (conflictingAppointments.length >= totalProfsCount) return false;
      }

      return true;
    });
  }, [
    effectiveTenant?.settings?.businessHours,
    effectiveTenant?.settings?.intervalMinutes,
    effectiveTenant?.settings?.minAdvanceHours,
    effectiveTenant?.settings?.workDays,
    effectiveTenant?.settings?.professionalSchedules,
    minAdvanceHours,
    selectedDayObj,
    selectedProf,
    selectedService,
    internalAppointments,
    displayProfessionals,
  ]);

  // Sincroniza horário selecionado com o primeiro disponível
  useEffect(() => {
    if (availableSlots.length > 0 && !availableSlots.includes(selectedTime)) {
      setSelectedTime(availableSlots[0]);
    }
  }, [availableSlots, selectedTime]);

  // Real Database Metrics
  const realAppointmentsCount = internalAppointments.length;
  const realRevenue = internalAppointments.reduce((sum, apt) => sum + (Number(apt.price) || 0), 0);
  const completedCount = internalAppointments.filter((a) => a.status === 'CONCLUÍDO').length;
  const cancelledCount = internalAppointments.filter((a) => a.status === 'CANCELADO').length;
  const estimatedViews = realAppointmentsCount > 0 ? realAppointmentsCount * 14 : 0;
  const conversionRate = estimatedViews > 0 ? ((realAppointmentsCount / estimatedViews) * 100).toFixed(1) : '0.0';
  const avoidedNoShowRate = realAppointmentsCount > 0
    ? (((realAppointmentsCount - cancelledCount) / realAppointmentsCount) * 100).toFixed(1)
    : '100';

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(publicUrl);
    triggerToast('Link público copiado com sucesso!', 'success');
  };

  const handleConfirmAppointment = async (e: React.FormEvent) => {
    e.preventDefault();

    if (authMode === 'novo-cadastro') {
      if (!customerName.trim() || !customerPhone.trim()) {
        triggerToast('Por favor, informe seu nome completo e WhatsApp.', 'error');
        return;
      }
    } else {
      if (!customerEmail.trim() && !customerPhone.trim()) {
        triggerToast('Informe seu e-mail ou WhatsApp para entrar.', 'error');
        return;
      }
    }

    if (!selectedService) {
      triggerToast('Selecione um serviço para continuar.', 'error');
      return;
    }

    // Validação das Fichas Prévias de Avaliação / Anamnese vinculadas ao serviço
    if (linkedForms.length > 0) {
      for (const form of linkedForms) {
        for (const section of form.sections) {
          for (const field of section.fields) {
            const ans = formAnswers[field.id];

            // 1. Validação para BOOLEAN COM TEXTO (Ex: Utiliza medicação atualmente? Sim -> Quais?)
            if (field.type === 'boolean_with_text') {
              if (field.required && (ans === undefined || ans === null || ans.has === undefined)) {
                triggerToast(`Na ficha "${form.title}", por favor responda "Sim" ou "Não" em "${field.label}".`, 'error');
                return;
              }
              if (ans?.has === true && (!ans?.details || !ans.details.trim())) {
                triggerToast(`Na ficha "${form.title}", você marcou "Sim" em "${field.label}". Por favor, especifique os detalhes no campo de texto.`, 'error');
                return;
              }
              continue;
            }

            // 2. Validação para BOOLEAN simples (Sim / Não)
            if (field.type === 'boolean') {
              if (field.required && (ans === undefined || ans === null)) {
                triggerToast(`Na ficha "${form.title}", por favor responda "Sim" ou "Não" em "${field.label}".`, 'error');
                return;
              }
              continue;
            }

            // 3. Validação para TERMOS DE CONSENTIMENTO
            if (field.type === 'terms') {
              if (field.required && !ans) {
                triggerToast(`Na ficha "${form.title}", é obrigatório aceitar os termos de consentimento para prosseguir.`, 'error');
                return;
              }
              continue;
            }

            // 4. Validação para ASSINATURA DIGITAL
            if (field.type === 'signature') {
              if (field.required && (!ans || typeof ans !== 'string' || !ans.trim())) {
                triggerToast(`Na ficha "${form.title}", preencha a assinatura digital com seu nome completo.`, 'error');
                return;
              }
              continue;
            }

            // 5. Validação para campos gerais obrigatórios
            if (field.required) {
              const isEmpty =
                ans === undefined ||
                ans === null ||
                (typeof ans === 'string' && !ans.trim()) ||
                (Array.isArray(ans) && ans.length === 0);

              if (isEmpty) {
                triggerToast(`Preencha o campo obrigatório "${field.label}" na ficha "${form.title}".`, 'error');
                return;
              }
            }
          }
        }
      }
    }

    // Se o estabelecimento exige sinal e ainda não exibiu a tela de pagamento do Pix
    if (effectiveAllowSignal && calculatedDepositAmount > 0 && !isDepositStepActive) {
      setIsDepositStepActive(true);
      return;
    }

    setIsSubmitting(true);


    try {
      // Quando 'any' (Qualquer Profissional), aloca o profissional que de fato está livre nesse horário
      let assignedProf: Professional | null = (selectedProf && selectedProf !== 'any') ? (selectedProf as Professional) : null;
      if (!assignedProf) {
        const [slotH, slotM] = selectedTime.split(':').map(Number);
        const slotStart = (slotH || 0) * 60 + (slotM || 0);
        const srvDur = parseInt(selectedService.duration?.replace(/\D/g, '') || '30', 10);
        const slotEnd = slotStart + srvDur;

        assignedProf = displayProfessionals.find((pro) => {
          const hasConflict = internalAppointments.some((apt) => {
            if (apt.status === 'CANCELADO' || apt.status === 'NAO_COMPARECEU') return false;
            const aptDateStr = apt.date ? apt.date.split('T')[0].trim() : '';
            const matchesDate =
              aptDateStr === selectedDayObj?.isoDate ||
              aptDateStr === selectedDayObj?.full;
            if (!matchesDate) return false;
            if (apt.professional !== pro.name) return false;

            const [aptH, aptM] = (apt.time || '09:00').split(':').map(Number);
            const aStart = (aptH || 0) * 60 + (aptM || 0);
            const aDur = parseInt(apt.duration?.replace(/\D/g, '') || '30', 10);
            const aEnd = aStart + aDur;

            return slotStart < aEnd && slotEnd > aStart;
          });
          return !hasConflict;
        }) || displayProfessionals[0] || null;
      }

      const proName = assignedProf?.name || (displayProfessionals[0]?.name || 'Profissional da Unidade');
      const proId = assignedProf?.id || (displayProfessionals[0]?.id || undefined);
      const prefix = (effectiveTenant?.name || 'AG').replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase() || 'AG';
      const bookingCode = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
      const effectiveName = customerName.trim() || (customerEmail ? customerEmail.split('@')[0] : 'Cliente');

      // Se houver sessão autenticada, garante cliente no Supabase (visitantes anônimos já são salvos atomicamente pela RPC create_public_booking)
      if (effectiveTenant?.id) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user) {
          try {
            await createClientInSupabase({
              tenantId: effectiveTenant.id,
              name: effectiveName,
              phone: customerPhone,
              email: customerEmail,
              favoriteService: selectedService.name,
              notes: customerPassword ? 'Cadastrado via Agendamento Online' : undefined,
            });
          } catch (clientErr) {
            console.warn('Aviso ao pré-vincular cliente:', clientErr);
          }
        }
      }

      // Se informou email e senha, registra no Supabase Auth para acesso ao portal (se já existir, segue normalmente)
      if (customerEmail?.trim() && customerPassword?.trim() && customerPassword.trim().length >= 6) {
        try {
          await supabase.auth.signUp({
            email: customerEmail.trim(),
            password: customerPassword.trim(),
            options: {
              data: {
                full_name: effectiveName,
                phone: customerPhone.trim(),
                account_type: 'cliente',
                tenant_id: effectiveTenant?.id,
              },
            },
          });
        } catch (authErr) {
          // Ignora caso usuário já exista ou retorno 422
        }
      }

      // Constrói os objetos de submissão de cada ficha de anamnese vinculada preenchida
      const builtSubmissions = linkedForms.map((form) => {
        const formAnswersFiltered: Record<string, any> = {};
        for (const section of form.sections) {
          for (const field of section.fields) {
            if (formAnswers[field.id] !== undefined) {
              formAnswersFiltered[field.id] = formAnswers[field.id];
            }
          }
        }
        if (formAnswers['terms_accepted'] !== undefined) {
          formAnswersFiltered['terms_accepted'] = formAnswers['terms_accepted'];
        }
        if (formAnswers['signature_accepted'] !== undefined) {
          formAnswersFiltered['signature_accepted'] = formAnswers['signature_accepted'];
        }

        return {
          formId: form.id,
          formTitle: form.title,
          tenantId: effectiveTenant?.id || '',
          clientId: customerPhone.replace(/\D/g, ''),
          clientName: effectiveName,
          clientPhone: customerPhone,
          clientEmail: customerEmail,
          serviceId: selectedService.id,
          serviceName: selectedService.name,
          professionalName: proName,
          appointmentId: bookingCode,
          answers: Object.keys(formAnswersFiltered).length > 0 ? formAnswersFiltered : formAnswers,
          signatureAccepted: Boolean(formAnswers['signature_accepted'] || formAnswers['terms_accepted'] || true),
          status: 'completo' as const,
        };
      });

      // Serializa no campo notes para gravação definitiva na tabela appointments do Supabase
      let appointmentNotes = customerEmail ? `Email: ${customerEmail} | Agendamento Online` : 'Agendamento Online';
      if (builtSubmissions.length > 0) {
        appointmentNotes += `\n__FORM_SUBMISSIONS__:${JSON.stringify(builtSubmissions)}`;
      }

      if (!effectiveTenant?.id) {
        triggerToast('Estabelecimento inválido para concluir o agendamento.', 'error');
        setIsSubmitting(false);
        return;
      }

      const resolvedMeetingUrl =
        isSelectedServiceConsultative && selectedModality === 'online'
          ? selectedService.onlineMeetingUrl || effectiveTenant?.settings?.defaultMeetingUrl || undefined
          : undefined;

      if (isSelectedServiceConsultative) {
        const modalityTag =
          selectedModality === 'online'
            ? `[Avaliação · Online / Meet]${resolvedMeetingUrl ? ` Sala: ${resolvedMeetingUrl}` : ''}`
            : '[Avaliação · Presencial]';
        appointmentNotes = appointmentNotes ? `${modalityTag} — ${appointmentNotes}` : modalityTag;
      }

      // Salva o agendamento no Supabase com validação atômica de concorrência (sem duplicar inserção)
      let savedAppointment: Appointment;
      try {
        savedAppointment = await createAppointmentInSupabase({
          tenantId: effectiveTenant.id,
          clientName: effectiveName,
          clientPhone: customerPhone,
          serviceId: selectedService.id,
          service: selectedService.name,
          professionalId: proId,
          professional: proName,
          date: selectedDayObj?.isoDate || selectedDate,
          time: selectedTime,
          price: servicePrice,
          duration: selectedService.duration,
          status: 'AGENDADO',
          notes: appointmentNotes,
          bookingModality: isSelectedServiceConsultative ? selectedModality : 'presencial',
          meetingUrl: resolvedMeetingUrl,
          isConsultation: isSelectedServiceConsultative,
        });
      } catch (aptErr: any) {
        if (aptErr?.message?.includes('HORARIO_INDISPONIVEL')) {
          const cleanMsg = aptErr.message.replace('HORARIO_INDISPONIVEL:', '').trim();
          triggerToast(`⚠️ ${cleanMsg}`, 'error');
          setSelectedTime('');
          fetchBusySlotsFromSupabase(effectiveTenant.id)
            .then((apts) => {
              if (apts) setInternalAppointments(apts);
            })
            .catch(() => {});
          setCurrentStep(3);
          setIsSubmitting(false);
          return;
        }
        throw aptErr;
      }

      // Se exige sinal, grava o registro real na tabela booking_payments do Supabase
      if (effectiveAllowSignal && calculatedDepositAmount > 0) {
        try {
          await createBookingPaymentInSupabase({
            tenantId: effectiveTenant.id,
            appointmentId: savedAppointment.id,
            clientName: effectiveName,
            clientPhone: customerPhone,
            serviceName: selectedService.name,
            totalServicePrice: servicePrice,
            depositAmount: calculatedDepositAmount,
            depositPercentage: depositType === 'percentage' ? Number(depositPercentage) : undefined,
            remainingAmount,
            paymentStatus: 'pendente',
            paymentGateway: configuredGateway,
            pixQrCode: depositQrCodeUrl || undefined,
            pixCopyPaste: depositPixPayload || undefined,
          });
        } catch (payErr) {
          console.warn('Aviso ao registrar sinal em booking_payments:', payErr);
        }
      }

      setInternalAppointments((prev) => [...prev, savedAppointment]);
      onAddAppointment(savedAppointment);

      // Persiste todas as fichas de avaliação / anamnese
      for (const sub of builtSubmissions) {
        try {
          await saveFormSubmission({ ...sub, appointmentId: savedAppointment.id });
        } catch (subErr) {
          console.warn(`Nota ao salvar respostas da ficha ${sub.formTitle}:`, subErr);
        }
      }

      setConfirmedBooking({
        code: bookingCode,
        serviceName: selectedService.name,
        profName: proName,
        time: selectedTime,
        date: selectedDate,
        total: selectedService.price,
        clientEmail: customerEmail,
      });

      setCurrentStep(5);
      triggerToast(`Agendamento #${bookingCode} confirmado com sucesso!`, 'success');
    } catch (err: any) {
      console.error('Erro ao registrar agendamento:', err);
      triggerToast('Erro ao registrar agendamento. Tente novamente.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setCurrentStep(1);
    setConfirmedBooking(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setCustomerPassword('');
    setCustomerNotes('');
    setFormAnswers({});
    try {
      sessionStorage.removeItem(`pb_step_${effectiveTenant?.slug || 'default'}`);
      sessionStorage.removeItem(`${storageKeyPrefix}_name`);
      sessionStorage.removeItem(`${storageKeyPrefix}_phone`);
      sessionStorage.removeItem(`${storageKeyPrefix}_email`);
      sessionStorage.removeItem(`${storageKeyPrefix}_answers`);
    } catch (e) {}
  };

  const handleSaveSettings = async () => {
    if (!effectiveTenant?.id) return;
    setIsSavingSettings(true);
    try {
      await updateTenant(effectiveTenant.id, {
        settings: {
          ...effectiveTenant.settings,
          allowSignalBooking: allowSignal,
          depositType: 'percentage',
          depositPercentage: Math.min(100, Math.max(1, Number(signalValue) || 30)),
          minAdvanceHours: Number(minAdvanceHours),
        },
      });
      triggerToast('Configurações de agendamento online salvas com sucesso!', 'success');
    } catch (err) {
      console.error(err);
      triggerToast('Erro ao salvar parâmetros.', 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  if (isLoadingSlugTenant || (!effectiveTenant && isLoadingTenants)) {
    return (
      <div className="min-h-[320px] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[#7c3aed] flex items-center justify-center text-white shadow-lg mb-3 animate-pulse">
          <span className="material-symbols-outlined animate-spin text-2xl">sync</span>
        </div>
        <p className="text-sm font-semibold text-[#131b2e]">Carregando agendamento online...</p>
      </div>
    );
  }

  if (!effectiveTenant) {
    return (
      <div className="min-h-[320px] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
          <span className="material-symbols-outlined text-3xl">domain_disabled</span>
        </div>
        <h2 className="text-lg font-bold text-[#131b2e]">Estabelecimento não encontrado</h2>
        <p className="text-xs text-[#7b7487] max-w-sm mt-1">
          Não foi possível localizar os dados da empresa para exibir o agendamento online.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300 relative">
      {/* Notificação Toast Flutuante */}
      {localToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-md w-[92%] animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-auto">
          <div
            className={`p-3.5 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-xs font-bold ${
              localToast.type === 'success'
                ? 'bg-emerald-600 text-white shadow-emerald-600/30'
                : localToast.type === 'info'
                ? 'bg-[#7c3aed] text-white shadow-purple-600/30'
                : 'bg-rose-600 text-white shadow-rose-600/30'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg shrink-0">
                {localToast.type === 'success'
                  ? 'check_circle'
                  : localToast.type === 'info'
                  ? 'info'
                  : 'error'}
              </span>
              <span className="leading-snug">{localToast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setLocalToast(null)}
              className="text-white/80 hover:text-white p-1 rounded-lg shrink-0"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Controls Header - APENAS VISÍVEL PARA O ADMINISTRADOR DA CLÍNICA NO PAINEL */}
      {!isPublic && (
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[#7c3aed] text-2xl">public</span>
              <h1 className="text-xl font-bold text-[#131b2e]">Agendamento Online Público</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
                Link Ativo
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#4a4455] mt-1">
              Configure as regras e pré-visualize como seus clientes agendam e criam conta com a sua marca.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode('gestao')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                viewMode === 'gestao'
                  ? 'bg-[#7c3aed] text-white shadow-sm'
                  : 'bg-[#f8f9fa] text-[#4a4455] hover:bg-[#eaedff]'
              }`}
            >
              <span className="material-symbols-outlined text-[1.125rem]">settings</span>
              Painel & Divulgação
            </button>
            <button
              onClick={() => setViewMode('preview-cliente')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                viewMode === 'preview-cliente'
                  ? 'bg-[#7c3aed] text-white shadow-sm'
                  : 'bg-[#f8f9fa] text-[#4a4455] hover:bg-[#eaedff]'
              }`}
            >
              <span className="material-symbols-outlined text-[1.125rem]">smartphone</span>
              Testar Fluxo do Cliente
            </button>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODO 1: GESTÃO DO LINK, DIVULGAÇÃO & QR CODE (PAINEL ADMIN) */}
      {/* ======================================================== */}
      {!isPublic && viewMode === 'gestao' && (
        <div className="w-full space-y-6">
          {/* Barra Compacta do Link de Agendamento */}
          <div className="w-full bg-white p-4 rounded-2xl border border-[#eaedff] shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#f2f3ff] text-[#7c3aed] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[1.25rem]">link</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[0.6875rem] font-bold text-[#7b7487] uppercase tracking-wider">
                    Link Exclusivo de Agendamento com a Sua Marca
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs sm:text-sm font-semibold text-[#131b2e] truncate select-all bg-[#f8f9fa] px-2.5 py-1 rounded-lg border border-[#eaedff] font-mono">
                    {publicUrl}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[#eaedff]">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7c3aed] text-white font-bold text-xs hover:bg-[#6b2fd8] transition-all shadow-xs"
              >
                <span className="material-symbols-outlined text-[1rem]">content_copy</span>
                Copiar Link
              </button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f2f3ff] text-[#131b2e] font-bold text-xs hover:bg-[#eaedff] transition-all border border-[#eaedff]"
              >
                <span className="material-symbols-outlined text-[1rem]">open_in_new</span>
                Abrir Link Público
              </a>
            </div>
          </div>

          {/* Grid de 3 Colunas com Estatísticas e QR Code */}
          <div className="w-full grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Coluna 1: Métricas de Conversão do Link */}
            <div className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-[#131b2e] flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">trending_up</span>
                Desempenho do Link no Mês
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                  <span className="text-[0.6875rem] font-semibold text-[#7b7487] uppercase">Visualizações</span>
                  <p className="text-2xl font-black text-[#131b2e] mt-1">{estimatedViews.toLocaleString('pt-BR')}</p>
                  <span className="text-[0.625rem] text-emerald-600 font-bold">
                    {estimatedViews > 0 ? '+14% esta semana' : 'Aguardando visitas'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                  <span className="text-[0.6875rem] font-semibold text-[#7b7487] uppercase">Agendamentos</span>
                  <p className="text-2xl font-black text-[#7c3aed] mt-1">{realAppointmentsCount}</p>
                  <span className="text-[0.625rem] text-emerald-600 font-bold">{conversionRate}% conversão</span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                  <span className="text-[0.6875rem] font-semibold text-[#7b7487] uppercase">Receita Online</span>
                  <p className="text-2xl font-black text-emerald-600 mt-1">
                    R$ {realRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <span className="text-[0.625rem] text-[#7b7487]">Sem intervenção humana</span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                  <span className="text-[0.6875rem] font-semibold text-[#7b7487] uppercase">Faltas Evitadas</span>
                  <p className="text-2xl font-black text-blue-600 mt-1">{avoidedNoShowRate}%</p>
                  <span className="text-[0.625rem] text-blue-700 font-bold">
                    {cancelledCount > 0 ? `${cancelledCount} cancelamento(s)` : 'Sem faltas registradas'}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-purple-50 border border-purple-100 text-xs text-[#4a4455] leading-relaxed">
                💡 <b>Dica de Ouro:</b> Clientes que agendam pelo link online têm 40% menos faltas porque recebem o voucher com botão de rota no WhatsApp!
              </div>
            </div>

            {/* Coluna 2: QR Code de Balcão / Recepção */}
            <div className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-sm flex flex-col justify-between items-center text-center space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#131b2e] flex items-center justify-center gap-2">
                  <span className="material-symbols-outlined text-[#7c3aed]">qr_code_2</span>
                  QR Code para Balcão & Display
                </h3>
                <p className="text-xs text-[#7b7487] mt-1">
                  Imprima e posicione na recepção para os clientes escanearem e agendarem o retorno.
                </p>
              </div>

              {/* QR Code Mock Visual */}
              <div className="p-4 bg-[#f8f9fa] rounded-2xl border border-[#eaedff] flex flex-col items-center shadow-2xs">
                <div className="w-40 h-40 bg-white p-2.5 rounded-xl border border-gray-200 flex items-center justify-center relative shadow-inner">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(publicUrl)}`}
                    alt="QR Code Agendamento"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-[0.6875rem] font-mono font-bold text-[#7c3aed] mt-2">
                  /agendar/{effectiveTenant.slug || 'empresa'}
                </span>
              </div>

              <button
                onClick={() => {
                  window.print();
                  triggerToast('Preparando impressão do display de QR Code!', 'info');
                }}
                className="w-full py-2.5 rounded-xl bg-[#131b2e] text-white text-xs font-bold hover:bg-[#283044] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[1rem]">print</span>
                Imprimir Display de Mesa
              </button>
            </div>

            {/* Coluna 3: Regras e Parâmetros da Reserva Online */}
            <div className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-[#131b2e] flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">tune</span>
                Regras de Agendamento Online
              </h3>

              <div className="space-y-3.5">
                <div className="flex items-center justify-between p-3 rounded-xl bg-[#f8f9fa] border border-[#eaedff]">
                  <div>
                    <p className="text-xs font-bold text-[#131b2e]">Cobrar Sinal de Reserva (Pix)</p>
                    <p className="text-[0.6875rem] text-[#7b7487]">Exige pagamento antecipado para garantir o horário</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowSignal}
                      onChange={(e) => setAllowSignal(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7c3aed]"></div>
                  </label>
                </div>

                {allowSignal && (
                  <div className="p-3 rounded-xl bg-[#f2f3ff] border border-purple-100">
                    <label className="block text-xs font-bold text-[#131b2e] mb-1">
                      Percentual do Sinal Exigido (%)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        value={signalValue}
                        onChange={(e) => setSignalValue(Math.min(100, Math.max(0, Number(e.target.value))))}
                        className="w-full pl-3 pr-8 py-1.5 rounded-lg border border-[#eaedff] text-xs font-bold text-[#7c3aed] focus:outline-none"
                      />
                      <span className="absolute right-3 top-1.5 text-xs font-bold text-[#7b7487]">%</span>
                    </div>
                    <span className="text-[0.625rem] text-[#7b7487] mt-1 block">
                      Calculado automaticamente sobre o preço do serviço e abatido no balcão.
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">
                    Antecedência Mínima para Agendar
                  </label>
                  <select
                    value={minAdvanceHours}
                    onChange={(e) => setMinAdvanceHours(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none cursor-pointer"
                  >
                    <option value="1">1 hora antes</option>
                    <option value="2">2 horas antes (Recomendado)</option>
                    <option value="4">4 horas antes</option>
                    <option value="24">24 horas de antecedência</option>
                  </select>
                </div>

                <button
                  onClick={handleSaveSettings}
                  disabled={isSavingSettings}
                  className="w-full py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isSavingSettings ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                      Salvando...
                    </>
                  ) : (
                    'Salvar Parâmetros'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODO 2: EXPERIÊNCIA DO CLIENTE (100% WHITE LABEL)        */}
      {/* ======================================================== */}
      {(isPublic || viewMode === 'preview-cliente') && (
        <div className="w-full py-2">
          <div
            className="bg-white rounded-3xl shadow-xl border border-[#eaedff] overflow-hidden mx-auto"
            style={{ width: '100%', maxWidth: '720px' }}
          >
            {/* Top Bar - APENAS EM MODO PREVIEW DO ADMIN INTERNO */}
            {!isPublic && (
              <div className="bg-[#1e1743] text-white px-5 py-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span className="font-semibold">Pré-visualização da Visão do Cliente • {effectiveTenant.name}</span>
                </div>
                <button
                  onClick={() => setViewMode('gestao')}
                  className="text-white/80 hover:text-white underline text-xs flex items-center gap-1 font-medium"
                >
                  <span className="material-symbols-outlined text-[0.875rem]">arrow_back</span>
                  Voltar às Configurações
                </button>
              </div>
            )}

            {/* Cabeçalho da Empresa / Estabelecimento (100% White Label) */}
            <div className="w-full p-6 bg-gradient-to-b from-[#f8f9fa] to-white border-b border-[#eaedff] flex flex-col items-center text-center gap-3">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-2xl font-black shadow-md"
                style={{ backgroundColor: primaryColor }}
              >
                {effectiveTenant.name.slice(0, 2).toUpperCase()}
              </div>

              <div className="w-full text-center px-4">
                <h1 className="text-xl sm:text-2xl font-black text-[#131b2e] tracking-tight">
                  {effectiveTenant.name}
                </h1>
                <p className="text-xs sm:text-sm text-[#4a4455] mt-1 text-center w-full block">
                  {effectiveTenant.address || 'Atendimento com horário marcado'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs text-[#7b7487]">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  Horários Disponíveis Hoje
                </span>
                {effectiveTenant.ownerPhone && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      <span className="material-symbols-outlined text-[1rem]">call</span>
                      {effectiveTenant.ownerPhone}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Wizard Progress Bar */}
            {currentStep < 5 && (
              <div className="px-6 py-4 bg-white border-b border-[#eaedff] flex items-center justify-between">
                {[
                  { num: 1, label: 'Serviço' },
                  { num: 2, label: 'Especialista' },
                  { num: 3, label: 'Data & Hora' },
                  { num: 4, label: 'Identificação' },
                ].map((step, idx) => (
                  <React.Fragment key={step.num}>
                    <div
                      onClick={() => currentStep > step.num && setCurrentStep(step.num)}
                      className={`flex items-center gap-2 cursor-pointer ${
                        currentStep === step.num
                          ? 'text-[#7c3aed] font-bold'
                          : currentStep > step.num
                          ? 'text-emerald-600 font-semibold'
                          : 'text-[#7b7487]'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                          currentStep === step.num
                            ? 'bg-[#7c3aed] text-white'
                            : currentStep > step.num
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-[#f2f3ff] text-[#7b7487]'
                        }`}
                      >
                        {currentStep > step.num ? (
                          <span className="material-symbols-outlined text-[0.875rem]">check</span>
                        ) : (
                          step.num
                        )}
                      </div>
                      <span className="hidden md:inline text-xs">{step.label}</span>
                    </div>
                    {idx < 3 && <div className="flex-1 h-0.5 bg-[#eaedff] mx-2 hidden sm:block"></div>}
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Wizard Content Body */}
            <div className="p-6">
              {/* PASSO 1: ESCOLHA DE SERVIÇO */}
              {currentStep === 1 && (
                <div className="space-y-5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-[#131b2e]">
                        1. Selecione o Procedimento
                      </h2>
                      <p className="text-xs text-[#7b7487]">Escolha o serviço desejado para ver a disponibilidade</p>
                    </div>
                    <span className="text-xs font-semibold text-[#7c3aed]">Passo 1 de 4</span>
                  </div>

                  {/* Filtro por categoria */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap capitalize transition-all ${
                          selectedCategory === cat
                            ? 'bg-[#7c3aed] text-white shadow-xs'
                            : 'bg-[#f8f9fa] text-[#4a4455] hover:bg-[#eaedff]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Lista de Serviços */}
                  {isLoadingCatalog ? (
                    <div className="p-8 rounded-2xl bg-[#f8f9fa] border border-[#eaedff] text-center flex flex-col items-center justify-center my-4">
                      <span className="material-symbols-outlined animate-spin text-[#7c3aed] text-3xl mb-2">sync</span>
                      <p className="text-xs font-semibold text-[#4a4455]">Carregando serviços disponíveis...</p>
                    </div>
                  ) : displayServices.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-[#f8f9fa] border border-[#eaedff] text-center flex flex-col items-center justify-center my-4">
                      <div className="w-12 h-12 rounded-2xl bg-purple-50 text-[#7c3aed] flex items-center justify-center mb-3">
                        <span className="material-symbols-outlined text-[1.75rem]">spa</span>
                      </div>
                      <h3 className="font-bold text-sm text-[#131b2e]">Nenhum serviço cadastrado ainda</h3>
                      <p className="text-xs text-[#7b7487] max-w-sm mt-1">
                        Este estabelecimento ainda não cadastrou procedimentos no banco de dados para agendamento online.
                      </p>
                      {!isPublic && onNavigate && (
                        <button
                          onClick={() => onNavigate('servicos')}
                          className="mt-4 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-semibold hover:bg-[#630ed4] transition-all"
                        >
                          Cadastrar Serviços no Catálogo
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 max-h-96 overflow-y-auto pr-1">
                      {displayServices.filter((s) => selectedCategory === 'todos' || s.category === selectedCategory).map((srv) => {
                        const isSelected = selectedService?.id === srv.id;
                        return (
                          <div
                            key={srv.id}
                            onClick={() => setSelectedService(srv)}
                            className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                              isSelected
                                ? 'border-[#7c3aed] bg-[#fdfcff] shadow-sm ring-1 ring-[#7c3aed]'
                                : 'border-[#eaedff] bg-white hover:border-[#7c3aed]/40'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                  isSelected ? 'bg-[#7c3aed] text-white' : 'bg-[#f2f3ff] text-[#7c3aed]'
                                }`}
                              >
                                <span className="material-symbols-outlined text-[1.25rem]">spa</span>
                              </div>
                              <div>
                                <h4 className="text-xs sm:text-sm font-bold text-[#131b2e]">{srv.name}</h4>
                                <p className="text-xs text-[#7b7487] line-clamp-1 mt-0.5">{srv.description}</p>
                                <div className="flex items-center gap-3 mt-1.5 text-xs text-[#7b7487]">
                                  <span className="flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[0.875rem]">schedule</span>
                                    {srv.duration}
                                  </span>
                                  <span>•</span>
                                  {isServiceConsultative(srv) ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-[#630ed4] border border-purple-200 text-[11px] font-bold">
                                      Sob consulta {(srv.consultationFee || 0) > 0 ? `• Taxa R$ ${(srv.consultationFee || 0).toFixed(2)}` : '• Avaliação'}
                                    </span>
                                  ) : (
                                    <span className="font-bold text-[#7c3aed]">
                                      R$ {srv.price.toFixed(2)}
                                    </span>
                                  )}
                                  {(() => {
                                    const linkedCount = tenantForms.filter((f) => f.active && f.linkedServiceIds?.includes(srv.id)).length;
                                    if (linkedCount === 0) return null;
                                    return (
                                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-[#630ed4] border border-purple-200">
                                        <span className="material-symbols-outlined text-[12px]">assignment</span>
                                        {linkedCount === 1 ? '1 Ficha de Anamnese' : `${linkedCount} Fichas de Anamnese`}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>

                            <div
                              className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                                isSelected ? 'border-[#7c3aed] bg-[#7c3aed] text-white' : 'border-[#ccc3d8]'
                              }`}
                            >
                              {isSelected && <span className="material-symbols-outlined text-[0.75rem]">check</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Escolha de Modalidade (Presencial ou Online / Google Meet) para Serviços Sob Consulta */}
                  {isSelectedServiceConsultative && (
                    <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-3">
                      <div>
                        <h4 className="text-xs font-bold text-[#131b2e] flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[#7c3aed] text-base">event_available</span>
                          Como você prefere fazer sua consulta de avaliação e orçamento?
                        </h4>
                        <p className="text-[11px] text-[#4a4455] mt-0.5">
                          O orçamento personalizado será passado durante a avaliação com o especialista.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {selectedServiceModalities.includes('presencial') && (
                          <button
                            type="button"
                            onClick={() => setSelectedModality('presencial')}
                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                              selectedModality === 'presencial'
                                ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-sm'
                                : 'bg-white text-[#131b2e] border-purple-200 hover:border-[#7c3aed]'
                            }`}
                          >
                            <span className="material-symbols-outlined text-lg shrink-0 mt-0.5">storefront</span>
                            <div>
                              <p className="text-xs font-bold">Presencial na Unidade</p>
                              <p className={`text-[10px] mt-0.5 ${selectedModality === 'presencial' ? 'text-purple-100' : 'text-[#7b7487]'}`}>
                                Avaliação pessoalmente com o profissional
                              </p>
                            </div>
                          </button>
                        )}
                        {selectedServiceModalities.includes('online') && (
                          <button
                            type="button"
                            onClick={() => setSelectedModality('online')}
                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                              selectedModality === 'online'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-white text-[#131b2e] border-emerald-200 hover:border-emerald-600'
                            }`}
                          >
                            <span className="material-symbols-outlined text-lg shrink-0 mt-0.5">videocam</span>
                            <div>
                              <p className="text-xs font-bold">Online via Google Meet</p>
                              <p className={`text-[10px] mt-0.5 ${selectedModality === 'online' ? 'text-emerald-100' : 'text-[#7b7487]'}`}>
                                Videochamada rápida para avaliação e orçamento
                              </p>
                            </div>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end pt-3 border-t border-[#eaedff]">
                    <button
                      type="button"
                      disabled={!selectedService || displayServices.length === 0}
                      onClick={() => setCurrentStep(2)}
                      className="px-6 py-2.5 rounded-xl bg-[#7c3aed] text-white font-semibold text-xs sm:text-sm hover:bg-[#6b2fd8] disabled:opacity-50 transition-all shadow-sm flex items-center gap-1.5"
                    >
                      Continuar
                      <span className="material-symbols-outlined text-[1rem]">arrow_forward</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PASSO 2: ESCOLHA DE PROFISSIONAL */}
              {currentStep === 2 && (
                <div className="space-y-5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-[#131b2e]">
                        2. Escolha o Profissional
                      </h2>
                      <p className="text-xs text-[#7b7487]">Selecione quem fará o seu atendimento</p>
                    </div>
                    <span className="text-xs font-semibold text-[#7c3aed]">Passo 2 de 4</span>
                  </div>

                  {isLoadingCatalog ? (
                    <div className="p-8 rounded-2xl bg-[#f8f9fa] border border-[#eaedff] text-center flex flex-col items-center justify-center my-4">
                      <span className="material-symbols-outlined animate-spin text-[#7c3aed] text-3xl mb-2">sync</span>
                      <p className="text-xs font-semibold text-[#4a4455]">Carregando profissionais disponíveis...</p>
                    </div>
                  ) : displayProfessionals.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-[#f8f9fa] border border-[#eaedff] text-center flex flex-col items-center justify-center my-4">
                      <div className="w-12 h-12 rounded-2xl bg-purple-50 text-[#7c3aed] flex items-center justify-center mb-3">
                        <span className="material-symbols-outlined text-[1.75rem]">person_off</span>
                      </div>
                      <h3 className="font-bold text-sm text-[#131b2e]">Nenhum profissional cadastrado ainda</h3>
                      <p className="text-xs text-[#7b7487] max-w-sm mt-1">
                        Este estabelecimento ainda não possui profissionais ativos cadastrados para agendamento online.
                      </p>
                      {!isPublic && onNavigate && (
                        <button
                          type="button"
                          onClick={() => onNavigate('profissionais')}
                          className="mt-4 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-semibold hover:bg-[#630ed4] transition-all"
                        >
                          Cadastrar Profissionais
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Opção Qualquer Profissional */}
                      <div
                        onClick={() => setSelectedProf('any')}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-3 ${
                          selectedProf === 'any'
                            ? 'border-[#7c3aed] bg-[#fdfcff] shadow-sm ring-1 ring-[#7c3aed]'
                            : 'border-[#eaedff] bg-white hover:border-[#7c3aed]/40'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-xl bg-purple-100 text-[#7c3aed] flex items-center justify-center font-bold">
                          <span className="material-symbols-outlined text-2xl">group</span>
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-[#131b2e]">Qualquer Profissional</h4>
                          <p className="text-[0.6875rem] text-emerald-600 font-bold mt-0.5">Maior disponibilidade de horário</p>
                        </div>
                      </div>

                      {/* Lista de Profissionais */}
                      {displayProfessionals.map((pro) => {
                        const isSelected = typeof selectedProf === 'object' && selectedProf?.id === pro.id;
                        return (
                          <div
                            key={pro.id}
                            onClick={() => setSelectedProf(pro)}
                            className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-3 ${
                              isSelected
                                ? 'border-[#7c3aed] bg-[#fdfcff] shadow-sm ring-1 ring-[#7c3aed]'
                                : 'border-[#eaedff] bg-white hover:border-[#7c3aed]/40'
                            }`}
                          >
                            <div className="w-12 h-12 rounded-xl bg-[#f2f3ff] text-[#7c3aed] flex items-center justify-center font-black">
                              {pro.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-[#131b2e]">{pro.name}</h4>
                              <p className="text-[0.6875rem] text-[#7b7487]">{pro.role}</p>
                              <div className="flex items-center gap-1 text-[0.625rem] text-amber-600 font-bold mt-0.5">
                                <span className="material-symbols-outlined text-[0.75rem] text-amber-500">star</span>
                                4.9 (84 avaliações)
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-[#eaedff]">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4a4455] hover:bg-[#f2f3ff]"
                    >
                      ← Voltar
                    </button>
                    <button
                      type="button"
                      disabled={isLoadingCatalog || displayProfessionals.length === 0}
                      onClick={() => setCurrentStep(3)}
                      className="px-6 py-2.5 rounded-xl bg-[#7c3aed] text-white font-semibold text-xs sm:text-sm hover:bg-[#6b2fd8] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm flex items-center gap-1.5"
                    >
                      Continuar
                      <span className="material-symbols-outlined text-[1rem]">arrow_forward</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PASSO 3: DATA E HORÁRIO */}
              {currentStep === 3 && (
                <div className="space-y-5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-[#131b2e]">
                        3. Escolha o Melhor Horário
                      </h2>
                      <p className="text-xs text-[#7b7487]">Selecione o dia e o horário conveniente</p>
                    </div>
                    <span className="text-xs font-semibold text-[#7c3aed]">Passo 3 de 4</span>
                  </div>

                  {/* Dias disponíveis */}
                  <div>
                    <label className="block text-xs font-bold text-[#131b2e] mb-2">Dia do Atendimento</label>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {availableDays.map((d) => (
                        <button
                          key={d.full}
                          type="button"
                          onClick={() => setSelectedDate(d.full)}
                          className={`p-3 rounded-xl border text-center transition-all ${
                            selectedDate === d.full
                              ? 'border-[#7c3aed] bg-[#7c3aed] text-white shadow-xs font-bold'
                              : 'border-[#eaedff] bg-[#f8f9fa] text-[#4a4455] hover:bg-white'
                          }`}
                        >
                          <span className="text-[0.6875rem] block opacity-80">{d.label}</span>
                          <span className="text-xs font-bold block mt-0.5">{d.date}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Horários disponíveis */}
                  <div>
                    <label className="block text-xs font-bold text-[#131b2e] mb-2">Horários Livres</label>
                    {availableSlots.length > 0 ? (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {availableSlots.map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setSelectedTime(slot)}
                            className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1 ${
                              selectedTime === slot
                                ? 'border-[#7c3aed] bg-[#fdfcff] text-[#7c3aed] ring-1 ring-[#7c3aed]'
                                : 'border-[#eaedff] bg-white text-[#131b2e] hover:border-[#7c3aed]/40'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[0.875rem]">schedule</span>
                            {slot}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                        <span className="material-symbols-outlined text-amber-600 text-lg">event_busy</span>
                        <div>
                          <p className="font-bold">Nenhum horário disponível para {selectedDayObj?.label?.toLowerCase() || 'esta data'}.</p>
                          <p className="text-[11px] text-amber-700">Todos os horários já passaram ou foram preenchidos. Por favor, escolha outro dia acima.</p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#eaedff]">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4a4455] hover:bg-[#f2f3ff]"
                    >
                      ← Voltar
                    </button>
                    <button
                      type="button"
                      disabled={availableSlots.length === 0}
                      onClick={() => setCurrentStep(4)}
                      className={`px-6 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all shadow-sm flex items-center gap-1.5 ${
                        availableSlots.length > 0
                          ? 'bg-[#7c3aed] text-white hover:bg-[#6b2fd8] cursor-pointer'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      Continuar para Identificação
                      <span className="material-symbols-outlined text-[1rem]">arrow_forward</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PASSO 4: IDENTIFICAÇÃO E CADASTRO DO CLIENTE (WHITE LABEL) */}
              {currentStep === 4 && (
                <form onSubmit={handleConfirmAppointment} className="space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between border-b border-[#eaedff] pb-3">
                    <div>
                      <h2 className="text-base font-bold text-[#131b2e]">
                        4. Identificação do Cliente
                      </h2>
                      <p className="text-xs text-[#7b7487]">Crie sua conta ou faça login para confirmar o agendamento</p>
                    </div>
                    <span className="text-xs font-semibold text-[#7c3aed]">Passo 4 de 4</span>
                  </div>

                  {/* Resumo do Procedimento Escolhido */}
                  <div className="p-3.5 rounded-xl bg-[#f8f5ff] border border-[#eaedff] flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-[#131b2e] block">{selectedService?.name}</span>
                      <span className="text-[#7b7487]">{selectedDate} às {selectedTime}</span>
                    </div>
                    <span className="font-black text-sm text-[#7c3aed]">
                      R$ {selectedService?.price.toFixed(2)}
                    </span>
                  </div>

                  {isDepositStepActive ? (
                    /* TELA DE CHECKOUT DO SINAL (MERCADO PAGO / PIX) */
                    <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
                      {/* Resumo do Valor */}
                      <div className="p-4 bg-purple-50 rounded-2xl border border-purple-200">
                        <div className="flex items-center justify-between text-xs font-bold text-purple-900 pb-2 border-b border-purple-200">
                          <span>Sinal de Reserva ({depositType === 'percentage' ? `${depositPercentage}%` : 'Valor Fixo'})</span>
                          <span className="text-lg font-black text-purple-900">
                            R$ {calculatedDepositAmount.toFixed(2).replace('.', ',')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-purple-700 pt-2">
                          <span>Total do Serviço: R$ {servicePrice.toFixed(2).replace('.', ',')}</span>
                          <span>Restante a pagar no local: R$ {remainingAmount.toFixed(2).replace('.', ',')}</span>
                        </div>
                      </div>

                      {/* Header do Gateway Mercado Pago (Quando Selecionado) */}
                      {configuredGateway === 'mercadopago' && (
                        <div className="p-3.5 bg-sky-50 rounded-2xl border border-sky-200 flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center font-bold shadow-xs">
                                <span className="material-symbols-outlined text-lg">account_balance</span>
                              </div>
                              <div>
                                <h4 className="text-xs font-bold text-sky-950">Pagamento Seguro via Mercado Pago</h4>
                                <p className="text-[10px] text-sky-700">Escolha pagar com Cartão de Crédito ou Pix</p>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-sky-200/80 text-sky-900 text-[10px] font-bold">
                              Mercado Pago
                            </span>
                          </div>

                          {/* Seletor de Forma de Pagamento dentro do Mercado Pago */}
                          <div className="grid grid-cols-2 gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => setPaymentMethodTab('cartao')}
                              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                paymentMethodTab === 'cartao'
                                  ? 'bg-sky-600 text-white shadow-xs'
                                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <span className="material-symbols-outlined text-sm">credit_card</span>
                              Cartão de Crédito
                            </button>

                            <button
                              type="button"
                              onClick={() => setPaymentMethodTab('pix')}
                              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                paymentMethodTab === 'pix'
                                  ? 'bg-sky-600 text-white shadow-xs'
                                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <span className="material-symbols-outlined text-sm">bolt</span>
                              Pix Mercado Pago
                            </button>
                          </div>

                          {!hasMpToken && (
                            <div className="text-[10px] text-sky-800 bg-sky-100/60 p-2 rounded-xl mt-1 flex items-start gap-1.5">
                              <span className="material-symbols-outlined text-[13px] text-sky-700 shrink-0 mt-0.5">info</span>
                              <span>
                                <strong>Modo de Teste Mercado Pago:</strong> O estabelecimento selecionou o Mercado Pago. O proprietário pode cadastrar o Access Token de produção no painel para automatização completa.
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* CONTEÚDO 1: CARTÃO DE CRÉDITO MERCADO PAGO */}
                      {configuredGateway === 'mercadopago' && paymentMethodTab === 'cartao' ? (
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                            <span className="text-xs font-bold text-slate-800">Dados do Cartão</span>
                            <div className="flex items-center gap-1 text-[10px] text-slate-400 font-bold">
                              <span>VISA</span> • <span>MASTERCARD</span> • <span>ELO</span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Número do Cartão de Crédito *
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                maxLength={19}
                                value={cardNumber}
                                onChange={(e) => {
                                  const v = e.target.value.replace(/\D/g, '').slice(0, 16);
                                  const formatted = v.match(/.{1,4}/g)?.join(' ') || v;
                                  setCardNumber(formatted);
                                }}
                                placeholder="0000 0000 0000 0000"
                                className="w-full h-10 px-3 pr-9 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                              />
                              <span className="material-symbols-outlined absolute right-2.5 top-2.5 text-slate-400 text-lg">
                                credit_card
                              </span>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Nome Impresso no Cartão *
                            </label>
                            <input
                              type="text"
                              value={cardHolder}
                              onChange={(e) => setCardHolder(e.target.value.toUpperCase())}
                              placeholder="COMO NO CARTÃO"
                              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Validade (MM/AA) *
                              </label>
                              <input
                                type="text"
                                maxLength={5}
                                value={cardExpiry}
                                onChange={(e) => {
                                  let v = e.target.value.replace(/\D/g, '').slice(0, 4);
                                  if (v.length >= 3) v = `${v.slice(0, 2)}/${v.slice(2)}`;
                                  setCardExpiry(v);
                                }}
                                placeholder="12/28"
                                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Código CVV *
                              </label>
                              <input
                                type="password"
                                maxLength={4}
                                value={cardCvv}
                                onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                placeholder="123"
                                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Parcelamento
                            </label>
                            <select
                              value={cardInstallments}
                              onChange={(e) => setCardInstallments(e.target.value)}
                              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none"
                            >
                              <option value="1">1x de R$ {calculatedDepositAmount.toFixed(2).replace('.', ',')} (sem juros)</option>
                              {calculatedDepositAmount >= 30 && (
                                <option value="2">2x de R$ {(calculatedDepositAmount / 2).toFixed(2).replace('.', ',')} (sem juros)</option>
                              )}
                              {calculatedDepositAmount >= 60 && (
                                <option value="3">3x de R$ {(calculatedDepositAmount / 3).toFixed(2).replace('.', ',')} (sem juros)</option>
                              )}
                            </select>
                          </div>

                          {/* Instruções do Estabelecimento */}
                          {depositInstructions && (
                            <div className="p-2.5 bg-purple-50/70 rounded-xl border border-purple-200 text-[11px] text-purple-900 flex items-start gap-2">
                              <span className="material-symbols-outlined text-purple-600 shrink-0 text-sm">campaign</span>
                              <span>{depositInstructions}</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                            <button
                              type="button"
                              onClick={() => setIsDepositStepActive(false)}
                              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4a4455] hover:bg-[#f2f3ff] cursor-pointer"
                            >
                              ← Voltar
                            </button>
                            <button
                              type="submit"
                              disabled={isSubmitting || !cardNumber || !cardHolder || !cardExpiry || !cardCvv}
                              className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs sm:text-sm transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              {isSubmitting ? 'Processando com Mercado Pago...' : `Pagar R$ ${calculatedDepositAmount.toFixed(2).replace('.', ',')} com Mercado Pago`}
                              <span className="material-symbols-outlined text-[1rem]">lock</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* CONTEÚDO 2: PIX (MERCADO PAGO OU CHAVE DIRETA) */
                        <>
                          {/* QR Code Pix */}
                          <div className="flex flex-col items-center justify-center p-5 bg-slate-50 rounded-2xl border border-slate-200 text-center">
                            <div className="w-48 h-48 bg-white p-2.5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-center mb-3">
                              <img
                                src={depositQrCodeUrl}
                                alt="QR Code Pix Sinal"
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="text-xs font-bold text-slate-800">
                              Abra o app do seu banco &gt; Pix &gt; Ler QR Code
                            </div>
                            <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px] text-emerald-600">verified</span>
                              <span>Favorecido: <strong>{depositMerchantName}</strong> ({depositMerchantCity})</span>
                            </div>
                          </div>

                          {/* Pix Copia e Cola */}
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">
                              Código Pix Copia e Cola:
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                readOnly
                                value={depositPixPayload}
                                className="w-full h-10 px-3 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono text-slate-600 truncate focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(depositPixPayload);
                                  triggerToast('Código Pix copiado! Cole no seu banco.', 'success');
                                }}
                                className="px-4 h-10 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-sm">content_copy</span>
                                Copiar
                              </button>
                            </div>
                          </div>

                          {/* Instruções do Estabelecimento */}
                          {depositInstructions && (
                            <div className="p-3 bg-purple-50/70 rounded-xl border border-purple-200/80 text-xs text-purple-900 flex items-start gap-2">
                              <span className="material-symbols-outlined text-purple-600 shrink-0 text-base">campaign</span>
                              <span>{depositInstructions}</span>
                            </div>
                          )}

                          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                            <span className="material-symbols-outlined text-amber-700 shrink-0 text-base">info</span>
                            <span>
                              Após realizar a transferência Pix de <strong>R$ {calculatedDepositAmount.toFixed(2).replace('.', ',')}</strong>, clique no botão verde abaixo para validar sua reserva na agenda.
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-[#eaedff]">
                            <button
                              type="button"
                              onClick={() => setIsDepositStepActive(false)}
                              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4a4455] hover:bg-[#f2f3ff] cursor-pointer"
                            >
                              ← Voltar aos meus dados
                            </button>
                            <button
                              type="submit"
                              disabled={isSubmitting}
                              className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs sm:text-sm hover:bg-emerald-700 transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              {isSubmitting ? 'Confirmando...' : 'Já fiz o Pix / Concluir Agendamento'}
                              <span className="material-symbols-outlined text-[1rem]">check_circle</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Tabs: Novo Cadastro vs Já sou Cliente */}
                      <div className="flex bg-[#f2f3ff] p-1 rounded-xl gap-1">
                        <button
                          type="button"
                          onClick={() => setAuthMode('novo-cadastro')}
                          className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                            authMode === 'novo-cadastro'
                              ? 'bg-white text-[#7c3aed] shadow-xs'
                              : 'text-[#4a4455] hover:text-[#131b2e]'
                          }`}
                        >
                          ✨ Primeira Vez (Criar Conta)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuthMode('ja-cliente')}
                          className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${
                            authMode === 'ja-cliente'
                              ? 'bg-white text-[#7c3aed] shadow-xs'
                              : 'text-[#4a4455] hover:text-[#131b2e]'
                          }`}
                        >
                          🔑 Já Tenho Cadastro
                        </button>
                      </div>

                      {authMode === 'novo-cadastro' ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[#131b2e] mb-1">
                                Seu Nome Completo *
                              </label>
                              <input
                                type="text"
                                placeholder="Ex: Mariana Silveira"
                                value={customerName}
                                onChange={(e) => setCustomerName(e.target.value)}
                                required
                                className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#131b2e] mb-1">
                                WhatsApp com DDD *
                              </label>
                              <input
                                type="tel"
                                placeholder="(11) 98452-1100"
                                value={customerPhone}
                                onChange={(e) => setCustomerPhone(e.target.value)}
                                required
                                className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-bold text-[#131b2e] mb-1">
                                E-mail (para login e recibo)
                              </label>
                              <input
                                type="email"
                                placeholder="mariana@email.com"
                                value={customerEmail}
                                onChange={(e) => setCustomerEmail(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-[#131b2e] mb-1">
                                Crie uma Senha de Acesso
                              </label>
                              <input
                                type="password"
                                placeholder="Para acessar seu portal depois"
                                value={customerPassword}
                                onChange={(e) => setCustomerPassword(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                              />
                            </div>
                          </div>

                          <p className="text-[0.6875rem] text-[#7b7487] flex items-center gap-1">
                            <span className="material-symbols-outlined text-[0.875rem] text-purple-600">verified_user</span>
                            Com esta senha, você poderá acessar o portal da clínica para ver seu histórico e pontos de fidelidade.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <label className="block text-xs font-bold text-[#131b2e] mb-1">
                              E-mail ou WhatsApp Cadastrado *
                            </label>
                            <input
                              type="text"
                              placeholder="mariana@email.com ou (11) 98452-1100"
                              value={customerEmail || customerPhone}
                              onChange={(e) => {
                                if (e.target.value.includes('@')) {
                                  setCustomerEmail(e.target.value);
                                } else {
                                  setCustomerPhone(e.target.value);
                                }
                              }}
                              required
                              className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-[#131b2e] mb-1">
                              Sua Senha *
                            </label>
                            <input
                              type="password"
                              placeholder="Sua senha de acesso"
                              value={customerPassword}
                              onChange={(e) => setCustomerPassword(e.target.value)}
                              required
                              className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                            />
                          </div>
                        </div>
                      )}

                      {/* FICHAS PRÉVIAS DE AVALIAÇÃO / ANAMNESE VINCULADAS AO SERVIÇO */}
                      {linkedForms.length > 0 && (
                        <div className="space-y-6">
                          {linkedForms.length > 1 && (
                            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-gradient-to-r from-purple-100/90 to-indigo-100/70 border border-purple-200">
                              <span className="text-xs font-bold text-purple-950 flex items-center gap-2">
                                <span className="material-symbols-outlined text-lg text-[#7c3aed]">clinical_notes</span>
                                Este procedimento requer o preenchimento de {linkedForms.length} fichas clínicas
                              </span>
                              <span className="text-[11px] font-bold text-purple-800 bg-white px-2.5 py-1 rounded-full border border-purple-300 shadow-2xs">
                                {linkedForms.length} Formulários
                              </span>
                            </div>
                          )}

                          {linkedForms.map((currentForm, formIdx) => (
                            <div
                              key={currentForm.id}
                              className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-purple-50/90 to-indigo-50/50 border-2 border-purple-200/90 shadow-xs space-y-4"
                            >
                              <div className="flex items-start justify-between gap-3 border-b border-purple-200/80 pb-3">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="material-symbols-outlined text-[#7c3aed] text-xl">assignment</span>
                                    <h3 className="text-sm font-bold text-[#131b2e]">{currentForm.title}</h3>
                                    {linkedForms.length > 1 && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white text-[#7c3aed] border border-purple-300 shadow-2xs">
                                        Ficha {formIdx + 1} de {linkedForms.length}
                                      </span>
                                    )}
                                    {currentForm.isRequired && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-[#7c3aed] text-white">
                                        Obrigatório
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#630ed4] mt-0.5">
                                    {currentForm.description ||
                                      'Preencha estas informações clínicas antes de realizar o procedimento para garantir sua segurança.'}
                                  </p>
                                </div>
                              </div>

                              <div className="space-y-4">
                                {currentForm.sections.map((section) => (
                                  <div key={section.id} className="space-y-3">
                                    {section.title && (
                                      <div className="border-b border-purple-100 pb-1">
                                        <h4 className="text-xs font-bold text-purple-950 uppercase tracking-wider">
                                          {section.title}
                                        </h4>
                                        {section.description && (
                                          <p className="text-[11px] text-purple-700">{section.description}</p>
                                        )}
                                      </div>
                                    )}

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                      {section.fields.map((field) => {
                                        const fieldVal = formAnswers[field.id];
                                        const isFullWidth =
                                          field.type === 'textarea' ||
                                          field.type === 'terms' ||
                                          field.type === 'signature' ||
                                          field.type === 'boolean_with_text' ||
                                          (field.options && field.options.length > 2);

                                        return (
                                          <div
                                            key={`${currentForm.id}_${field.id}`}
                                            className={isFullWidth ? 'sm:col-span-2 space-y-1' : 'space-y-1'}
                                          >
                                            <label className="block text-xs font-bold text-[#131b2e]">
                                              {field.label}{' '}
                                              {field.required && <span className="text-rose-500">*</span>}
                                            </label>

                                            {field.subLabel && (
                                              <p className="text-[11px] text-[#7b7487] mb-1">{field.subLabel}</p>
                                            )}

                                            {/* TEXT / NUMBER / DATE */}
                                            {(field.type === 'text' || field.type === 'number' || field.type === 'date') && (
                                              <input
                                                type={field.type}
                                                value={fieldVal || ''}
                                                placeholder={field.placeholder || ''}
                                                onChange={(e) =>
                                                  setFormAnswers((prev) => ({
                                                    ...prev,
                                                    [field.id]: e.target.value,
                                                  }))
                                                }
                                                className="w-full h-9 px-3 rounded-xl border border-purple-200 bg-white text-xs text-[#131b2e] focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed]"
                                              />
                                            )}

                                            {/* SIGNATURE */}
                                            {field.type === 'signature' && (
                                              <div className="space-y-1">
                                                <input
                                                  type="text"
                                                  value={fieldVal || ''}
                                                  placeholder={field.placeholder || 'Digite seu nome completo como assinatura legal'}
                                                  onChange={(e) =>
                                                    setFormAnswers((prev) => ({
                                                      ...prev,
                                                      [field.id]: e.target.value,
                                                      signature_accepted: Boolean(e.target.value.trim()),
                                                    }))
                                                  }
                                                  className="w-full h-9 px-3 rounded-xl border border-purple-200 bg-white text-xs font-mono text-[#131b2e] focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed]"
                                                />
                                                <p className="text-[10px] text-slate-500 italic">
                                                  A digitação do seu nome completo tem validade jurídica de confirmação digital.
                                                </p>
                                              </div>
                                            )}

                                            {/* TEXTAREA */}
                                            {field.type === 'textarea' && (
                                              <textarea
                                                rows={3}
                                                value={fieldVal || ''}
                                                placeholder={field.placeholder || ''}
                                                onChange={(e) =>
                                                  setFormAnswers((prev) => ({
                                                    ...prev,
                                                    [field.id]: e.target.value,
                                                  }))
                                                }
                                                className="w-full p-2.5 rounded-xl border border-purple-200 bg-white text-xs text-[#131b2e] focus:outline-none focus:border-[#7c3aed] focus:ring-1 focus:ring-[#7c3aed]"
                                              />
                                            )}

                                            {/* BOOLEAN (SIM / NÃO) */}
                                            {field.type === 'boolean' && (
                                              <div className="flex items-center gap-2 pt-0.5">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setFormAnswers((prev) => ({
                                                      ...prev,
                                                      [field.id]: false,
                                                    }))
                                                  }
                                                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                                                    fieldVal === false
                                                      ? 'bg-slate-700 text-white border-slate-700 shadow-xs'
                                                      : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-50'
                                                  }`}
                                                >
                                                  Não
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setFormAnswers((prev) => ({
                                                      ...prev,
                                                      [field.id]: true,
                                                    }))
                                                  }
                                                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                                                    fieldVal === true
                                                      ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                                                      : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-50'
                                                  }`}
                                                >
                                                  Sim
                                                </button>
                                              </div>
                                            )}

                                            {/* BOOLEAN COM TEXTO (Ex: Medicação contínua? Sim -> Qual?) */}
                                            {field.type === 'boolean_with_text' && (
                                              <div className="space-y-2 pt-0.5">
                                                <div className="flex items-center gap-2">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setFormAnswers((prev) => ({
                                                        ...prev,
                                                        [field.id]: { has: false, details: '' },
                                                      }))
                                                    }
                                                    className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                                                      fieldVal?.has === false
                                                        ? 'bg-slate-700 text-white border-slate-700 shadow-xs'
                                                        : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-50'
                                                    }`}
                                                  >
                                                    Não
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setFormAnswers((prev) => ({
                                                        ...prev,
                                                        [field.id]: { has: true, details: fieldVal?.details || '' },
                                                      }))
                                                    }
                                                    className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all ${
                                                      fieldVal?.has === true
                                                        ? 'bg-[#7c3aed] text-white border-[#7c3aed] shadow-xs'
                                                        : 'bg-white text-slate-700 border-purple-200 hover:bg-purple-50'
                                                    }`}
                                                  >
                                                    Sim
                                                  </button>
                                                </div>

                                                {fieldVal?.has === true && (
                                                  <div className="space-y-1 pt-1 animate-in fade-in duration-200">
                                                    <label className="block text-[11px] font-bold text-purple-950">
                                                      Informe quais medicamentos e posologia <span className="text-rose-500">*</span>:
                                                    </label>
                                                    <input
                                                      type="text"
                                                      value={fieldVal?.details || ''}
                                                      placeholder={field.placeholder || 'Ex: Medicamento X 50mg 1x/dia, antialérgico, etc.'}
                                                      onChange={(e) =>
                                                        setFormAnswers((prev) => ({
                                                          ...prev,
                                                          [field.id]: { has: true, details: e.target.value },
                                                        }))
                                                      }
                                                      className={`w-full h-9 px-3 rounded-xl border bg-white text-xs text-[#131b2e] focus:outline-none transition-all ${
                                                        !fieldVal?.details?.trim()
                                                          ? 'border-amber-400 focus:border-rose-500 ring-1 ring-amber-300'
                                                          : 'border-purple-300 focus:border-[#7c3aed]'
                                                      }`}
                                                    />
                                                    {!fieldVal?.details?.trim() && (
                                                      <p className="text-[10px] text-amber-700 font-semibold flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-[13px] text-amber-600">info</span>
                                                        Obrigatório especificar os medicamentos ao selecionar "Sim".
                                                      </p>
                                                    )}
                                                  </div>
                                                )}
                                              </div>
                                            )}

                                            {/* SELECT */}
                                            {field.type === 'select' && (
                                              <select
                                                value={fieldVal || ''}
                                                onChange={(e) =>
                                                  setFormAnswers((prev) => ({
                                                    ...prev,
                                                    [field.id]: e.target.value,
                                                  }))
                                                }
                                                className="w-full h-9 px-3 rounded-xl border border-purple-200 bg-white text-xs text-[#131b2e] focus:outline-none focus:border-[#7c3aed]"
                                              >
                                                <option value="">Selecione uma opção...</option>
                                                {field.options?.map((opt) => (
                                                  <option key={opt} value={opt}>
                                                    {opt}
                                                  </option>
                                                ))}
                                              </select>
                                            )}

                                            {/* RADIO */}
                                            {field.type === 'radio' && (
                                              <div className="space-y-1.5 pt-1">
                                                {field.options?.map((opt) => (
                                                  <label
                                                    key={opt}
                                                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                                                  >
                                                    <input
                                                      type="radio"
                                                      name={`${currentForm.id}_${field.id}`}
                                                      value={opt}
                                                      checked={fieldVal === opt}
                                                      onChange={() =>
                                                        setFormAnswers((prev) => ({
                                                          ...prev,
                                                          [field.id]: opt,
                                                        }))
                                                      }
                                                      className="text-[#7c3aed] focus:ring-[#7c3aed]"
                                                    />
                                                    <span>{opt}</span>
                                                  </label>
                                                ))}
                                              </div>
                                            )}

                                            {/* CHECKBOX MULTIPLO */}
                                            {field.type === 'checkbox' && (
                                              <div className="space-y-1.5 pt-1">
                                                {field.options?.map((opt) => {
                                                  const currentArr: string[] = Array.isArray(fieldVal) ? fieldVal : [];
                                                  const isChecked = currentArr.includes(opt);
                                                  return (
                                                    <label
                                                      key={opt}
                                                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        value={opt}
                                                        checked={isChecked}
                                                        onChange={(e) => {
                                                          const updated = e.target.checked
                                                            ? [...currentArr, opt]
                                                            : currentArr.filter((item) => item !== opt);
                                                          setFormAnswers((prev) => ({
                                                            ...prev,
                                                            [field.id]: updated,
                                                          }));
                                                        }}
                                                        className="rounded text-[#7c3aed] focus:ring-[#7c3aed]"
                                                      />
                                                      <span>{opt}</span>
                                                    </label>
                                                  );
                                                })}
                                              </div>
                                            )}

                                            {/* TERMOS DE CONSENTIMENTO E ORIENTAÇÕES */}
                                            {field.type === 'terms' && (
                                              <div className="space-y-2 pt-1">
                                                {field.termsText && (
                                                  <div className="max-h-36 overflow-y-auto p-3 rounded-xl bg-white border border-purple-200 text-[11px] text-[#4a4455] leading-relaxed whitespace-pre-line shadow-inner">
                                                    {field.termsText}
                                                  </div>
                                                )}
                                                <label className="flex items-start gap-2 text-xs font-semibold text-[#131b2e] cursor-pointer pt-1">
                                                  <input
                                                    type="checkbox"
                                                    checked={Boolean(fieldVal)}
                                                    onChange={(e) =>
                                                      setFormAnswers((prev) => ({
                                                        ...prev,
                                                        [field.id]: e.target.checked,
                                                        terms_accepted: e.target.checked,
                                                      }))
                                                    }
                                                    className="mt-0.5 rounded text-[#7c3aed] focus:ring-[#7c3aed]"
                                                  />
                                                  <span>
                                                    Declaro que li, compreendi e concordo com todos os termos e que as
                                                    informações prestadas são verdadeiras.
                                                  </span>
                                                </label>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {effectiveAllowSignal && calculatedDepositAmount > 0 && (
                        <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 flex items-start gap-2.5">
                          <span className="material-symbols-outlined text-purple-700 text-[1.25rem] shrink-0">
                            {configuredGateway === 'mercadopago' ? 'account_balance' : 'savings'}
                          </span>
                          <div>
                            <p className="font-bold">
                              Sinal de Reserva: R$ {calculatedDepositAmount.toFixed(2).replace('.', ',')} ({depositType === 'percentage' ? `${depositPercentage}%` : 'Fixo'})
                            </p>
                            <p className="text-[0.6875rem] text-purple-700 mt-0.5">
                              {configuredGateway === 'mercadopago'
                                ? 'Para garantir a vaga na agenda, você pagará o sinal via Mercado Pago (Cartão de Crédito ou Pix) no próximo passo.'
                                : 'Para garantir a vaga na agenda, você pagará o sinal via Pix no próximo passo (abatido do valor total no atendimento).'}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-3 border-t border-[#eaedff]">
                        <button
                          type="button"
                          onClick={() => setCurrentStep(3)}
                          className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4a4455] hover:bg-[#f2f3ff] cursor-pointer"
                        >
                          ← Voltar
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs sm:text-sm hover:bg-emerald-700 transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          {effectiveAllowSignal && calculatedDepositAmount > 0
                            ? configuredGateway === 'mercadopago'
                              ? 'Avançar para Pagamento (Mercado Pago)'
                              : 'Avançar para Pagamento do Sinal'
                            : isSubmitting
                            ? 'Confirmando...'
                            : 'Confirmar e Finalizar Agendamento'}
                          <span className="material-symbols-outlined text-[1rem]">arrow_forward</span>
                        </button>
                      </div>
                    </>
                  )}

                </form>
              )}

              {/* PASSO 5: SUCESSO & VOUCHER COM ACESSO AO PORTAL DO CLIENTE */}
              {currentStep === 5 && confirmedBooking && (
                <div className="text-center py-6 space-y-5 animate-in zoom-in-95 duration-200">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                    <span className="material-symbols-outlined text-3xl">check</span>
                  </div>

                  <div>
                    <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider bg-emerald-50 px-3 py-1 rounded-full">
                      Agendamento Confirmado com Sucesso!
                    </span>
                    <h3 className="text-2xl font-black text-[#131b2e] mt-2">
                      Código da Reserva: #{confirmedBooking.code}
                    </h3>
                    <p className="text-xs text-[#7b7487] mt-1">
                      Enviamos a confirmação detalhada para o seu WhatsApp/E-mail.
                    </p>
                  </div>

                  {/* Resumo do Voucher */}
                  <div className="max-w-md mx-auto p-4 rounded-2xl bg-[#f8f9fa] border border-[#eaedff] text-left text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[#7b7487]">Estabelecimento:</span>
                      <span className="font-bold text-[#131b2e]">{effectiveTenant.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#7b7487]">Serviço:</span>
                      <span className="font-bold text-[#131b2e]">{confirmedBooking.serviceName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#7b7487]">Especialista:</span>
                      <span className="font-bold text-[#131b2e]">{confirmedBooking.profName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#7b7487]">Data & Horário:</span>
                      <span className="font-bold text-[#7c3aed]">{confirmedBooking.date} às {confirmedBooking.time}</span>
                    </div>
                    <div className="flex justify-between border-t border-[#eaedff] pt-2">
                      <span className="font-bold text-[#131b2e]">Valor Total:</span>
                      <span className="font-black text-sm text-emerald-600">
                        R$ {confirmedBooking.total.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Portal do Cliente White Label Callout */}
                  <div className="max-w-md mx-auto p-4 rounded-2xl bg-purple-50 border border-purple-100 text-center space-y-2">
                    <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#7c3aed]">
                      <span className="material-symbols-outlined text-[1.125rem]">badge</span>
                      Seu Portal Exclusivo do Cliente
                    </div>
                    <p className="text-[0.6875rem] text-[#4a4455]">
                      Acompanhe o status do seu agendamento, consulte seus pontos de fidelidade e faça novos pedidos no seu portal.
                    </p>
                    <a
                      href={portalUrl}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-all shadow-sm w-full"
                    >
                      <span className="material-symbols-outlined text-[1rem]">account_circle</span>
                      Acessar Meu Portal do Cliente
                    </a>
                  </div>

                  {/* Ações adicionais */}
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleReset}
                      className="px-5 py-2.5 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#4a4455] hover:bg-[#f8f9fa] transition-colors"
                    >
                      Agendar Outro Procedimento
                    </button>
                    {effectiveTenant.ownerPhone && (
                      <a
                        href={`https://wa.me/55${effectiveTenant.ownerPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                          `Olá, acabei de agendar o serviço ${confirmedBooking.serviceName} (#${confirmedBooking.code}) pelo link online!`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1.5"
                      >
                        <span className="material-symbols-outlined text-[1rem]">chat</span>
                        Falar no WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
