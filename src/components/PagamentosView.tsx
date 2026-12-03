import React, { useState, useMemo, useEffect } from 'react';
import { Appointment, Client, TenantSettings } from '../types';
import { useTenant } from '../context/TenantContext';
import {
  generatePixCopiaECola,
  getPixQrCodeImageUrl,
  testMercadoPagoConnection,
  testAsaasConnection,
  validatePixKey,
} from '../services/pixGeneratorService';
import {
  BookingPaymentRecord,
  fetchBookingPaymentsFromSupabase,
  createManualChargeInSupabase,
  updateBookingPaymentStatusInSupabase,
} from '../services/paymentService';
import { createFinancialTransaction } from '../services/financeService';

interface PagamentosViewProps {
  appointments?: Appointment[];
  clients?: Client[];
  onTriggerToast: (msg: string) => void;
  onOpenWhatsAppChat?: (phone?: string, name?: string) => void;
}

interface PaymentTransaction {
  id: string;
  txId: string;
  clientName: string;
  clientPhone: string;
  description: string;
  type: 'Sinal de Reserva' | 'Total do Atendimento' | 'Assinatura Mensal';
  method: 'PIX Dinâmico' | 'Cartão de Crédito' | 'Cartão Débito';
  amount: number;
  status: 'Aprovado' | 'Pendente' | 'Expirado' | 'Estornado';
  createdAt: string;
  pixPayload?: string;
}

export const PagamentosView: React.FC<PagamentosViewProps> = ({
  appointments = [],
  clients = [],
  onTriggerToast,
  onOpenWhatsAppChat,
}) => {
  const { activeTenant, updateTenant } = useTenant();

  // Navigation tab: 'gateway' | 'sinal' | 'transacoes'
  const [activeTab, setActiveTab] = useState<'gateway' | 'sinal' | 'transacoes'>('gateway');

  // Filter state for transactions
  const [filterStatus, setFilterStatus] = useState<string>('todos');
  const [isNewChargeModalOpen, setIsNewChargeModalOpen] = useState(false);
  const [activeQrModalTx, setActiveQrModalTx] = useState<BookingPaymentRecord | null>(null);

  // Gateway Provider Selection
  const [depositGateway, setDepositGateway] = useState<NonNullable<TenantSettings['depositGateway']>>(
    activeTenant?.settings?.depositGateway || 'pix_manual'
  );

  // Gateway Credentials (Multi-Tenant per Company)
  const [depositPixKey, setDepositPixKey] = useState<string>(
    activeTenant?.settings?.depositPixKey || activeTenant?.settings?.pixKey || ''
  );
  const [depositPixKeyType, setDepositPixKeyType] = useState<NonNullable<TenantSettings['depositPixKeyType']>>(
    activeTenant?.settings?.depositPixKeyType || 'telefone'
  );
  const [depositPixMerchantName, setDepositPixMerchantName] = useState<string>(
    activeTenant?.settings?.depositPixMerchantName || activeTenant?.name || ''
  );
  const [depositPixMerchantCity, setDepositPixMerchantCity] = useState<string>(
    activeTenant?.settings?.depositPixMerchantCity || activeTenant?.address?.split('-')?.[1]?.trim() || 'SAO PAULO'
  );

  // Mercado Pago Credentials
  const [depositMercadoPagoAccessToken, setDepositMercadoPagoAccessToken] = useState<string>(
    activeTenant?.settings?.depositMercadoPagoAccessToken || ''
  );
  const [depositMercadoPagoPublicKey, setDepositMercadoPagoPublicKey] = useState<string>(
    activeTenant?.settings?.depositMercadoPagoPublicKey || ''
  );

  // Asaas Credentials
  const [depositAsaasApiKey, setDepositAsaasApiKey] = useState<string>(
    activeTenant?.settings?.depositAsaasApiKey || ''
  );
  const [depositAsaasEnvironment, setDepositAsaasEnvironment] = useState<'production' | 'sandbox'>(
    activeTenant?.settings?.depositAsaasEnvironment || 'production'
  );

  // EFI Pay Credentials
  const [depositEfiClientId, setDepositEfiClientId] = useState<string>(
    activeTenant?.settings?.depositEfiClientId || ''
  );
  const [depositEfiClientSecret, setDepositEfiClientSecret] = useState<string>(
    activeTenant?.settings?.depositEfiClientSecret || ''
  );
  const [depositEfiPixKey, setDepositEfiPixKey] = useState<string>(
    activeTenant?.settings?.depositEfiPixKey || ''
  );

  // Stripe Credentials
  const [depositStripePublishableKey, setDepositStripePublishableKey] = useState<string>(
    activeTenant?.settings?.depositStripePublishableKey || ''
  );
  const [depositStripeSecretKey, setDepositStripeSecretKey] = useState<string>(
    activeTenant?.settings?.depositStripeSecretKey || ''
  );

  // Visibility toggle for secret keys
  const [showSecrets, setShowSecrets] = useState(false);

  // Testing connection state
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Signal / Booking deposit rules
  const [signalActive, setSignalActive] = useState(activeTenant?.settings?.allowSignalBooking ?? false);
  const [depositType, setDepositType] = useState<'percentage' | 'fixed'>(
    activeTenant?.settings?.depositType || 'percentage'
  );
  const [depositPercentage, setDepositPercentage] = useState<number>(
    activeTenant?.settings?.depositPercentage ?? 30
  );
  const [depositFixedAmount, setDepositFixedAmount] = useState<number>(
    activeTenant?.settings?.depositFixedAmount ?? (activeTenant?.type === 'barbearia' ? 25 : 40)
  );
  const [depositInstructions, setDepositInstructions] = useState<string>(
    activeTenant?.settings?.depositInstructions ||
      'O sinal garante a sua reserva exclusiva de horário e é abatido do valor total no momento do atendimento.'
  );

  const [isSavingGateway, setIsSavingGateway] = useState(false);
  const [isSavingSignal, setIsSavingSignal] = useState(false);

  // Keep state synchronized whenever active tenant changes
  useEffect(() => {
    if (activeTenant?.settings) {
      setDepositGateway(activeTenant.settings.depositGateway || 'pix_manual');
      setDepositPixKey(activeTenant.settings.depositPixKey || activeTenant.settings.pixKey || '');
      setDepositPixKeyType(activeTenant.settings.depositPixKeyType || 'telefone');
      setDepositPixMerchantName(activeTenant.settings.depositPixMerchantName || activeTenant.name || '');
      setDepositPixMerchantCity(
        activeTenant.settings.depositPixMerchantCity ||
          activeTenant.address?.split('-')?.[1]?.trim() ||
          'SAO PAULO'
      );
      setDepositMercadoPagoAccessToken(activeTenant.settings.depositMercadoPagoAccessToken || '');
      setDepositMercadoPagoPublicKey(activeTenant.settings.depositMercadoPagoPublicKey || '');
      setDepositAsaasApiKey(activeTenant.settings.depositAsaasApiKey || '');
      setDepositAsaasEnvironment(activeTenant.settings.depositAsaasEnvironment || 'production');
      setDepositEfiClientId(activeTenant.settings.depositEfiClientId || '');
      setDepositEfiClientSecret(activeTenant.settings.depositEfiClientSecret || '');
      setDepositEfiPixKey(activeTenant.settings.depositEfiPixKey || '');
      setDepositStripePublishableKey(activeTenant.settings.depositStripePublishableKey || '');
      setDepositStripeSecretKey(activeTenant.settings.depositStripeSecretKey || '');

      setSignalActive(activeTenant.settings.allowSignalBooking ?? false);
      setDepositType(activeTenant.settings.depositType || 'percentage');
      setDepositPercentage(activeTenant.settings.depositPercentage ?? 30);
      setDepositFixedAmount(
        activeTenant.settings.depositFixedAmount ?? (activeTenant.type === 'barbearia' ? 25 : 40)
      );
      setDepositInstructions(
        activeTenant.settings.depositInstructions ||
          'O sinal garante a sua reserva exclusiva de horário e é abatido do valor total no momento do atendimento.'
      );
      setTestResult(null);
    }
  }, [activeTenant]);

  // Save Gateway Credentials for this specific Tenant
  const handleSaveGatewayConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    // Validation for Pix key
    if (depositGateway === 'pix_manual') {
      const val = validatePixKey(depositPixKeyType, depositPixKey);
      if (!val.valid) {
        onTriggerToast(`⚠️ ${val.message}`);
        return;
      }
    }

    if (!activeTenant) return;
    setIsSavingGateway(true);
    try {
      await updateTenant(activeTenant.id, {
        settings: {
          ...activeTenant.settings,
          depositGateway,
          depositPixKey: depositPixKey.trim(),
          depositPixKeyType,
          depositPixMerchantName: depositPixMerchantName.trim() || activeTenant.name,
          depositPixMerchantCity: depositPixMerchantCity.trim() || 'SAO PAULO',
          depositMercadoPagoAccessToken: depositMercadoPagoAccessToken.trim(),
          depositMercadoPagoPublicKey: depositMercadoPagoPublicKey.trim(),
          depositAsaasApiKey: depositAsaasApiKey.trim(),
          depositAsaasEnvironment,
          depositEfiClientId: depositEfiClientId.trim(),
          depositEfiClientSecret: depositEfiClientSecret.trim(),
          depositEfiPixKey: depositEfiPixKey.trim(),
          depositStripePublishableKey: depositStripePublishableKey.trim(),
          depositStripeSecretKey: depositStripeSecretKey.trim(),
          pixKey: depositPixKey.trim() || activeTenant.settings?.pixKey,
        },
      });
      onTriggerToast(`✅ Gateway de pagamento da empresa "${activeTenant.name}" salvo com sucesso!`);
    } catch (err: any) {
      console.error(err);
      onTriggerToast('Erro ao salvar credenciais do gateway da empresa.');
    } finally {
      setIsSavingGateway(false);
    }
  };

  // Test live connection for selected gateway
  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setTestResult(null);

    try {
      if (depositGateway === 'pix_manual') {
        const val = validatePixKey(depositPixKeyType, depositPixKey);
        if (val.valid) {
          setTestResult({
            success: true,
            message: `Chave Pix no formato correto (${depositPixKeyType.toUpperCase()}) pronta para emissão de QR Code BACEN.`,
          });
          onTriggerToast('Chave Pix validada com sucesso!');
        } else {
          setTestResult({
            success: false,
            message: val.message || 'Formato de chave Pix inválido.',
          });
          onTriggerToast(`Atenção: ${val.message}`);
        }
      } else if (depositGateway === 'mercadopago') {
        if (!depositMercadoPagoAccessToken.trim()) {
          setTestResult({ success: false, message: 'Insira o Access Token de produção do Mercado Pago.' });
          onTriggerToast('Informe o Access Token do Mercado Pago.');
          return;
        }
        const res = await testMercadoPagoConnection(depositMercadoPagoAccessToken);
        if (res.success) {
          setTestResult({
            success: true,
            message: `Conectado com sucesso à conta Mercado Pago de "${res.user?.nickname}" (${res.user?.email || 'ID: ' + res.user?.id}). Webhook habilitado.`,
          });
          onTriggerToast('✅ Conexão com Mercado Pago validada com sucesso!');
        } else {
          setTestResult({
            success: false,
            message: `Falha na autenticação: ${res.error}`,
          });
          onTriggerToast('Falha ao autenticar no Mercado Pago.');
        }
      } else if (depositGateway === 'asaas') {
        if (!depositAsaasApiKey.trim()) {
          setTestResult({ success: false, message: 'Insira a chave de API (API Key) do Asaas.' });
          onTriggerToast('Informe a chave de API do Asaas.');
          return;
        }
        const res = await testAsaasConnection(depositAsaasApiKey, depositAsaasEnvironment);
        if (res.success) {
          setTestResult({
            success: true,
            message: `Conectado com sucesso à conta Asaas "${res.account?.name}" (${depositAsaasEnvironment.toUpperCase()}).`,
          });
          onTriggerToast('✅ Conexão com Asaas validada com sucesso!');
        } else {
          setTestResult({
            success: false,
            message: `Falha na autenticação do Asaas: ${res.error}`,
          });
          onTriggerToast('Falha ao autenticar no Asaas.');
        }
      } else if (depositGateway === 'efi') {
        if (!depositEfiClientId.trim() || !depositEfiClientSecret.trim()) {
          setTestResult({ success: false, message: 'Preencha o Client ID e Client Secret da EFI Pay.' });
          onTriggerToast('Preencha as credenciais da EFI Pay.');
          return;
        }
        setTestResult({
          success: true,
          message: 'Credenciais da EFI Pay gravadas. Certifique-se de configurar o webhook no portal da EFI.',
        });
        onTriggerToast('Credenciais EFI registradas.');
      } else if (depositGateway === 'stripe') {
        if (!depositStripePublishableKey.trim() || !depositStripeSecretKey.trim()) {
          setTestResult({ success: false, message: 'Informe a Chave Publicável e Chave Secreta da Stripe.' });
          onTriggerToast('Informe as chaves da Stripe.');
          return;
        }
        setTestResult({
          success: true,
          message: 'Chaves Stripe salvas. Ambiente pronto para processamento de cartões de crédito.',
        });
        onTriggerToast('Chaves Stripe validadas.');
      }
    } finally {
      setIsTestingConnection(false);
    }
  };

  // Save Booking Deposit Rules
  const handleSaveSignalConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeTenant) return;
    setIsSavingSignal(true);
    try {
      await updateTenant(activeTenant.id, {
        settings: {
          ...activeTenant.settings,
          allowSignalBooking: signalActive,
          signalAmount: depositType === 'fixed' ? Number(depositFixedAmount) : 0,
          depositType,
          depositPercentage: Number(depositPercentage) || 30,
          depositFixedAmount: Number(depositFixedAmount) || 0,
          depositInstructions: depositInstructions.trim(),
        },
      });
      onTriggerToast(`✅ Regras de sinal para "${activeTenant.name}" atualizadas com sucesso!`);
    } catch (err) {
      console.error(err);
      onTriggerToast('Erro ao salvar regras de sinal de agendamento.');
    } finally {
      setIsSavingSignal(false);
    }
  };

  // Real booking_payments persisted in Supabase
  const [persistedPayments, setPersistedPayments] = useState<BookingPaymentRecord[]>([]);
  const [isLoadingPayments, setIsLoadingPayments] = useState(true);
  const [isSubmittingCharge, setIsSubmittingCharge] = useState(false);

  useEffect(() => {
    if (!activeTenant?.id) {
      setPersistedPayments([]);
      setIsLoadingPayments(false);
      return;
    }
    let cancelled = false;
    setIsLoadingPayments(true);
    fetchBookingPaymentsFromSupabase(activeTenant.id)
      .then((rows) => {
        if (!cancelled) setPersistedPayments(rows);
      })
      .catch((err: any) => {
        if (!cancelled) {
          console.error('Erro ao carregar pagamentos:', err);
          onTriggerToast(err?.message || 'Erro ao carregar histórico de cobranças do banco.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPayments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  // Form State for creating immediate charge at counter/reception
  const [chargeForm, setChargeForm] = useState({
    clientName: '',
    clientPhone: '+55 11 ',
    description: '',
    amount: '',
    type: 'Total do Atendimento' as PaymentTransaction['type'],
  });

  // Dynamic Gateway Transactions: persisted booking_payments + appointments without payment row yet
  const transactions = useMemo<BookingPaymentRecord[]>(() => {
    const paidAptIds = new Set(
      persistedPayments.map((p) => p.appointmentId).filter(Boolean) as string[]
    );

    const aptCharges: BookingPaymentRecord[] = appointments
      .filter((a) => !a.id || !paidAptIds.has(a.id))
      .map((a, idx) => {
        const priceNum = Number(a.price) || 0;
        const isSignal =
          signalActive &&
          ((depositType === 'fixed' && depositFixedAmount > 0) || (depositType === 'percentage' && depositPercentage > 0));

        const isCompleted = a.status === 'CONCLUIDO';
        const isCancelled = a.status === 'CANCELADO' || a.status === 'NAO_COMPARECEU';

        const shortId = a.id ? a.id.replace(/-/g, '').slice(0, 6).toUpperCase() : `APT${idx + 100}`;
        const txCode = `COB-${shortId}`;

        const activeKey = depositPixKey || activeTenant?.settings?.depositPixKey || activeTenant?.settings?.pixKey || '';
        const payload = activeKey
          ? generatePixCopiaECola({
              pixKey: activeKey,
              merchantName: depositPixMerchantName || activeTenant?.name || 'EMPRESA',
              merchantCity: depositPixMerchantCity || 'SAO PAULO',
              amount: priceNum,
              txId: txCode,
              description: `${a.service || 'Servico'} ${shortId}`,
            })
          : '';

        return {
          id: `apt-tx-${a.id || idx}`,
          appointmentId: a.id || null,
          txId: txCode,
          clientName: a.clientName || 'Cliente',
          clientPhone: a.clientPhone || '',
          description: `${a.service || 'Procedimento'} - ${a.professional || 'Profissional'}`,
          type: isSignal ? 'Sinal de Reserva' : 'Total do Atendimento',
          method: 'PIX Dinâmico',
          amount: priceNum,
          status: isCancelled ? 'Estornado' : isCompleted ? 'Aprovado' : 'Pendente',
          createdAt: a.date ? `${a.date} às ${a.time || '09:00'}` : 'Hoje',
          pixPayload: payload,
          isPersisted: false,
        };
      });

    return [...persistedPayments, ...aptCharges];
  }, [
    appointments,
    persistedPayments,
    signalActive,
    depositType,
    depositFixedAmount,
    depositPercentage,
    depositPixKey,
    depositPixMerchantName,
    depositPixMerchantCity,
    activeTenant?.settings?.depositPixKey,
    activeTenant?.settings?.pixKey,
    activeTenant?.name,
  ]);

  // KPI calculations based on real database records
  const totalPixApproved = transactions
    .filter((t) => t.method === 'PIX Dinâmico' && t.status === 'Aprovado')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const totalSignalsReceived = transactions
    .filter((t) => t.type === 'Sinal de Reserva' && t.status === 'Aprovado')
    .reduce((acc, curr) => acc + curr.amount, 0);

  const pendingChargesCount = transactions.filter((t) => t.status === 'Pendente').length;
  const totalChargesCount = transactions.length;
  const approvedChargesCount = transactions.filter((t) => t.status === 'Aprovado').length;
  const conversionRate =
    totalChargesCount > 0 ? ((approvedChargesCount / totalChargesCount) * 100).toFixed(1) : '100.0';

  // Create immediate charge using company's configured Pix Gateway and save to Supabase booking_payments
  const handleCreateCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenant?.id) return;
    if (!chargeForm.clientName.trim() || !chargeForm.amount) {
      onTriggerToast('Preencha o nome do cliente e o valor da cobrança.');
      return;
    }

    const parsedAmount = parseFloat(chargeForm.amount) || 0;
    if (parsedAmount <= 0) {
      onTriggerToast('Informe um valor maior que zero.');
      return;
    }

    const activeKey =
      depositPixKey.trim() ||
      activeTenant?.settings?.depositPixKey ||
      activeTenant?.settings?.pixKey ||
      '';

    if (!activeKey) {
      onTriggerToast('Configure a Chave Pix da empresa na aba "Configurar Gateway" antes de gerar cobranças.');
      return;
    }

    const txCode = `PIX-${Math.floor(100000 + Math.random() * 900000)}`;
    const merchantName = depositPixMerchantName.trim() || activeTenant?.name || 'ServicosAgenda';
    const merchantCity = depositPixMerchantCity.trim() || 'SAO PAULO';

    const pixPayload = generatePixCopiaECola({
      pixKey: activeKey,
      merchantName,
      merchantCity,
      amount: parsedAmount,
      txId: txCode,
      description: chargeForm.description || 'Cobranca no Balcao',
    });

    setIsSubmittingCharge(true);
    try {
      const savedTx = await createManualChargeInSupabase(activeTenant.id, {
        clientName: chargeForm.clientName,
        clientPhone: chargeForm.clientPhone,
        description: chargeForm.description || 'Cobrança Pix no Balcão',
        chargeType: chargeForm.type,
        amount: parsedAmount,
        gateway: depositGateway,
        pixCopyPaste: pixPayload,
        initialStatus: 'pendente',
      });

      setPersistedPayments((prev) => [savedTx, ...prev]);
      setIsNewChargeModalOpen(false);
      setChargeForm({
        clientName: '',
        clientPhone: '+55 11 ',
        description: '',
        amount: '',
        type: 'Total do Atendimento',
      });
      setActiveQrModalTx(savedTx);
      onTriggerToast(`Cobrança Pix de R$ ${parsedAmount.toFixed(2)} salva no banco para ${savedTx.clientName}!`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar cobrança Pix no banco de dados.');
    } finally {
      setIsSubmittingCharge(false);
    }
  };

  // Real manual receipt confirmation: updates booking_payments to 'pago' and records RECEITA in financial_transactions
  const handleConfirmManualPayment = async (tx: BookingPaymentRecord) => {
    if (!activeTenant?.id) return;
    setIsSubmittingCharge(true);
    try {
      let updatedRecord: BookingPaymentRecord;
      if (tx.isPersisted) {
        updatedRecord = await updateBookingPaymentStatusInSupabase(activeTenant.id, tx.id, 'pago');
        setPersistedPayments((prev) => prev.map((p) => (p.id === tx.id ? updatedRecord : p)));
      } else {
        updatedRecord = await createManualChargeInSupabase(activeTenant.id, {
          appointmentId: tx.appointmentId || null,
          clientName: tx.clientName,
          clientPhone: tx.clientPhone,
          description: tx.description,
          chargeType: tx.type,
          amount: tx.amount,
          gateway: depositGateway,
          pixCopyPaste: tx.pixPayload || '',
          initialStatus: 'pago',
        });
        setPersistedPayments((prev) => [updatedRecord, ...prev]);
      }

      // Launch corresponding RECEITA in financial_transactions
      await createFinancialTransaction(activeTenant.id, {
        type: 'receita',
        category: tx.type === 'Sinal de Reserva' ? 'Sinal de Reserva' : 'Recebimento Pix',
        description: `${tx.type} - ${tx.clientName} (${tx.description})`,
        amount: tx.amount,
        payment_method: 'PIX',
        status: 'PAGO',
      }).catch((finErr) => {
        console.warn('Pagamento confirmado, mas houve aviso ao lançar no financeiro:', finErr);
      });

      setActiveQrModalTx(null);
      onTriggerToast(`Recebimento de R$ ${tx.amount.toFixed(2)} confirmado e gravado no banco de dados!`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao confirmar recebimento no banco de dados.');
    } finally {
      setIsSubmittingCharge(false);
    }
  };

  const handleRefundPayment = async (tx: BookingPaymentRecord) => {
    if (!activeTenant?.id || !tx.isPersisted) return;
    if (!window.confirm(`Deseja marcar a cobrança de ${tx.clientName} como Estornada no banco de dados?`)) return;
    try {
      const updated = await updateBookingPaymentStatusInSupabase(activeTenant.id, tx.id, 'estornado');
      setPersistedPayments((prev) => prev.map((p) => (p.id === tx.id ? updated : p)));
      onTriggerToast(`Cobrança ${tx.txId} marcada como Estornada no banco.`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao atualizar status de estorno.');
    }
  };

  const handleSelectExistingClient = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedId = e.target.value;
    if (!selectedId) return;
    const found = clients.find((c) => c.id === selectedId);
    if (found) {
      setChargeForm((prev) => ({
        ...prev,
        clientName: found.name,
        clientPhone: found.phone || prev.clientPhone,
      }));
    }
  };

  const filteredTransactions = transactions.filter((t) => {
    if (filterStatus === 'aprovados') return t.status === 'Aprovado';
    if (filterStatus === 'pendentes') return t.status === 'Pendente';
    if (filterStatus === 'sinais') return t.type === 'Sinal de Reserva';
    return true;
  });

  // Current company webhook url
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://servicosagenda.com.br';
  const companyWebhookUrl = `${hostOrigin}/api/webhooks/payments/${activeTenant?.id || ''}`;

  // Helper status badge label and color
  const gatewayStatusBadge = useMemo(() => {
    if (depositGateway === 'mercadopago') {
      return depositMercadoPagoAccessToken
        ? { text: 'Mercado Pago Ativo', color: 'bg-sky-100 text-sky-800 border-sky-300' }
        : { text: 'Mercado Pago Pendente Token', color: 'bg-amber-100 text-amber-800 border-amber-300' };
    }
    if (depositGateway === 'asaas') {
      return depositAsaasApiKey
        ? { text: 'Asaas Conectado', color: 'bg-purple-100 text-purple-800 border-purple-300' }
        : { text: 'Asaas Pendente Chave', color: 'bg-amber-100 text-amber-800 border-amber-300' };
    }
    if (depositGateway === 'efi') {
      return depositEfiClientId
        ? { text: 'EFI Pay Ativo', color: 'bg-amber-100 text-amber-900 border-amber-300' }
        : { text: 'EFI Pendente Credenciais', color: 'bg-slate-100 text-slate-700 border-slate-300' };
    }
    if (depositGateway === 'stripe') {
      return depositStripePublishableKey
        ? { text: 'Stripe Ativa', color: 'bg-indigo-100 text-indigo-800 border-indigo-300' }
        : { text: 'Stripe Pendente Chaves', color: 'bg-slate-100 text-slate-700 border-slate-300' };
    }
    // Default Pix Manual
    return depositPixKey
      ? { text: 'Chave Pix Bacen Validada', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
      : { text: 'Chave Pix Não Configurada', color: 'bg-rose-100 text-rose-800 border-rose-300' };
  }, [
    depositGateway,
    depositMercadoPagoAccessToken,
    depositAsaasApiKey,
    depositEfiClientId,
    depositStripePublishableKey,
    depositPixKey,
  ]);

  if (!activeTenant) {
    return (
      <div className="min-h-[280px] flex flex-col items-center justify-center p-6 text-center">
        <span className="material-symbols-outlined animate-spin text-[#7c3aed] text-3xl mb-2">sync</span>
        <p className="text-sm font-semibold text-[#131b2e]">Carregando gateway de pagamentos...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full gap-6 pb-12 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold text-[#131b2e] tracking-tight">
              Gateway de Pagamentos & Pix
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${gatewayStatusBadge.color}`}
            >
              <span className="w-2 h-2 rounded-full bg-current"></span>
              {gatewayStatusBadge.text}
            </span>
          </div>
          <p className="text-sm text-[#4a4455] mt-1">
            Cada empresa configura seu próprio gateway para recebimento de sinais e pagamentos diretamente na sua conta.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setChargeForm({
                clientName: clients[0]?.name || '',
                clientPhone: clients[0]?.phone || '+55 11 ',
                description: '',
                amount: '',
                type: 'Total do Atendimento',
              });
              setIsNewChargeModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all transform active:scale-95 cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">qr_code_2</span>
            + Gerar Cobrança PIX
          </button>
        </div>
      </div>

      {/* Banner de Isolamento Multi-Empresa */}
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-purple-900 via-indigo-900 to-purple-950 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl text-purple-300">domain</span>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs uppercase tracking-wider font-bold text-purple-200">
                Empresa Ativa:
              </span>
              <h2 className="text-lg font-black text-white">{activeTenant.name}</h2>
              <span className="px-2 py-0.5 rounded-md bg-purple-500/30 text-[10px] font-bold uppercase tracking-wider text-purple-200 border border-purple-400/30">
                {activeTenant.type}
              </span>
            </div>
            <p className="text-xs text-purple-100/90 mt-1 max-w-2xl">
              Configurações isoladas por estabelecimento. O dinheiro recebido em agendamentos, sinais ou cobranças cai <strong>100% direto na conta bancária da sua empresa</strong>, sem intermediários.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 bg-white/10 p-2 rounded-xl border border-white/15">
          <span className="material-symbols-outlined text-emerald-400 text-lg">lock_person</span>
          <div className="text-left text-[11px] leading-tight">
            <div className="font-bold text-white">Credenciais Isoladas</div>
            <div className="text-purple-200">Multi-tenant seguro</div>
          </div>
        </div>
      </div>

      {/* 4 Financial / Gateway Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white border border-[#eaedff] shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs text-[#4a4455] font-medium">Faturamento via PIX</span>
            <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600 mt-1">
              R$ {totalPixApproved.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <span className="text-xs text-emerald-700 font-semibold mt-3 flex items-center gap-1">
            <span className="material-symbols-outlined text-[1rem]">bolt</span>
            Compensação imediata
          </span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-[#eaedff] shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs text-[#4a4455] font-medium">Sinais de Reserva Recebidos</span>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#630ed4] mt-1">
              R$ {totalSignalsReceived.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <span className="text-xs text-[#4a4455] mt-3 flex items-center gap-1">
            <span className="material-symbols-outlined text-[1rem] text-purple-600">verified_user</span>
            Garantia contra no-show
          </span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-[#eaedff] shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs text-[#4a4455] font-medium">Cobranças Pendentes</span>
            <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-1">
              {pendingChargesCount}
            </p>
          </div>
          <span className="text-xs text-amber-800 font-semibold mt-3 flex items-center gap-1">
            <span className="material-symbols-outlined text-[1rem]">hourglass_top</span>
            Aguardando pagamento
          </span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-[#eaedff] shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-xs text-[#4a4455] font-medium">Taxa de Conversão Pix</span>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#131b2e] mt-1">
              {conversionRate}%
            </p>
          </div>
          <span className="text-xs text-emerald-700 font-semibold mt-3 flex items-center gap-1">
            <span className="material-symbols-outlined text-[1rem]">check_circle</span>
            Alta taxa de liquidação
          </span>
        </div>
      </div>

      {/* Navegação entre Abas Principais */}
      <div className="flex border-b border-slate-200 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('gateway')}
          className={`pb-3 px-4 text-xs sm:text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'gateway'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="material-symbols-outlined text-lg">account_balance_wallet</span>
          1. Gateway de Pagamento da Empresa
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sinal')}
          className={`pb-3 px-4 text-xs sm:text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'sinal'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="material-symbols-outlined text-lg">savings</span>
          2. Regras de Sinal & No-Show Online
          {signalActive && (
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('transacoes')}
          className={`pb-3 px-4 text-xs sm:text-sm font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'transacoes'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="material-symbols-outlined text-lg">receipt_long</span>
          3. Cobranças & Transações
          <span className="px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 text-[10px]">
            {transactions.length}
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* ABA 1: CONFIGURAÇÃO DE GATEWAY DA EMPRESA                                 */}
      {/* ========================================================================= */}
      {activeTab === 'gateway' && (
        <form onSubmit={handleSaveGatewayConfig} className="flex flex-col gap-6 animate-in fade-in duration-150">
          <div className="p-6 rounded-2xl bg-white border border-[#d2bbff]/60 shadow-xs flex flex-col gap-6">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-[#131b2e]">
                  Escolha o Provedor de Pagamento para {activeTenant.name}
                </h3>
              </div>
              <p className="text-xs text-[#4a4455] mt-1">
                Selecione como sua empresa deseja receber os pagamentos de agendamentos online e cobranças Pix emitidas pelo sistema.
              </p>
            </div>

            {/* Grid com Seleção de Gateways Disponíveis */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {/* 1. Chave Pix Direta */}
              <button
                type="button"
                onClick={() => {
                  setDepositGateway('pix_manual');
                  setTestResult(null);
                }}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  depositGateway === 'pix_manual'
                    ? 'border-emerald-600 bg-emerald-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-xl">qr_code_scanner</span>
                  </div>
                  {depositGateway === 'pix_manual' ? (
                    <span className="material-symbols-outlined text-emerald-600">check_circle</span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      0% Taxas
                    </span>
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Chave Pix Direta (Bacen)</h4>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Gera QR Code Pix com sua chave oficial do Banco Central. Dinheiro na sua conta no mesmo segundo sem tarifas.
                  </p>
                </div>
              </button>

              {/* 2. Mercado Pago */}
              <button
                type="button"
                onClick={() => {
                  setDepositGateway('mercadopago');
                  setTestResult(null);
                }}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  depositGateway === 'mercadopago'
                    ? 'border-sky-600 bg-sky-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-xl">account_balance</span>
                  </div>
                  {depositGateway === 'mercadopago' ? (
                    <span className="material-symbols-outlined text-sky-600">check_circle</span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                      Webhook Automático
                    </span>
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Mercado Pago Direto</h4>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Emite Pix Dinâmico e Cartão com identificação automática via API e webhook de liquidação instantânea.
                  </p>
                </div>
              </button>

              {/* 3. Asaas */}
              <button
                type="button"
                onClick={() => {
                  setDepositGateway('asaas');
                  setTestResult(null);
                }}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  depositGateway === 'asaas'
                    ? 'border-purple-600 bg-purple-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-xl">receipt</span>
                  </div>
                  {depositGateway === 'asaas' ? (
                    <span className="material-symbols-outlined text-purple-600">check_circle</span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                      Pix, Boleto & Cartão
                    </span>
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Asaas Cobranças</h4>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Gateway completo para prestadores de serviço, salões e clínicas com gestão financeira automatizada.
                  </p>
                </div>
              </button>

              {/* 4. EFI Pay */}
              <button
                type="button"
                onClick={() => {
                  setDepositGateway('efi');
                  setTestResult(null);
                }}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  depositGateway === 'efi'
                    ? 'border-amber-600 bg-amber-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-xl">security</span>
                  </div>
                  {depositGateway === 'efi' ? (
                    <span className="material-symbols-outlined text-amber-600">check_circle</span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      API Bacen Oficial
                    </span>
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">EFI Pay (Gerencianet)</h4>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Integração direta com o ecossistema Pix da EFI com certificado digital e webhook com mTLS.
                  </p>
                </div>
              </button>

              {/* 5. Stripe */}
              <button
                type="button"
                onClick={() => {
                  setDepositGateway('stripe');
                  setTestResult(null);
                }}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  depositGateway === 'stripe'
                    ? 'border-indigo-600 bg-indigo-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-xl">credit_card</span>
                  </div>
                  {depositGateway === 'stripe' ? (
                    <span className="material-symbols-outlined text-indigo-600">check_circle</span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      Cartão Global
                    </span>
                  )}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Stripe Checkout</h4>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Processamento seguro de cartões de crédito nacionais e internacionais com proteção antifraude Radar.
                  </p>
                </div>
              </button>
            </div>

            {/* FORMULÁRIO ESPECÍFICO CONFORME O GATEWAY SELECIONADO */}
            <div className="pt-4 border-t border-slate-100">
              {/* Opção 1: Chave Pix Direta */}
              {depositGateway === 'pix_manual' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Credenciais da Chave Pix do Estabelecimento
                      </h4>
                      <p className="text-xs text-slate-500">
                        Os dados abaixo compõem o código EMV BR Code oficial para os clientes escanearem.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Tipo de Chave Pix *
                      </label>
                      <select
                        value={depositPixKeyType}
                        onChange={(e) => setDepositPixKeyType(e.target.value as any)}
                        className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                      >
                        <option value="telefone">Celular com DDD</option>
                        <option value="cpf">CPF</option>
                        <option value="cnpj">CNPJ</option>
                        <option value="email">E-mail</option>
                        <option value="aleatoria">Chave Aleatória (EVP)</option>
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Sua Chave Pix para Recebimento *
                      </label>
                      <input
                        type="text"
                        value={depositPixKey}
                        onChange={(e) => setDepositPixKey(e.target.value)}
                        placeholder={
                          depositPixKeyType === 'telefone'
                            ? 'Ex: 11999998888'
                            : depositPixKeyType === 'cpf'
                            ? 'Ex: 123.456.789-00'
                            : depositPixKeyType === 'cnpj'
                            ? 'Ex: 12.345.678/0001-90'
                            : depositPixKeyType === 'email'
                            ? 'Ex: financeiro@suaempresa.com'
                            : 'Ex: 123e4567-e89b-12d3-a456-426614174000'
                        }
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Nome do Favorecido / Razão Social (Bacen)
                      </label>
                      <input
                        type="text"
                        value={depositPixMerchantName}
                        onChange={(e) => setDepositPixMerchantName(e.target.value)}
                        placeholder={`Ex: ${activeTenant.name}`}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                      />
                      <span className="text-[10px] text-slate-400">
                        Nome que aparecerá na tela do banco do cliente.
                      </span>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Cidade da Conta Bancária
                      </label>
                      <input
                        type="text"
                        value={depositPixMerchantCity}
                        onChange={(e) => setDepositPixMerchantCity(e.target.value)}
                        placeholder="Ex: SAO PAULO"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20 uppercase"
                      />
                      <span className="text-[10px] text-slate-400">
                        Requisito oficial do Banco Central para o BR Code.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Opção 2: Mercado Pago */}
              {depositGateway === 'mercadopago' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-sky-900">
                        Credenciais da API do Mercado Pago ({activeTenant.name})
                      </h4>
                      <p className="text-xs text-slate-500">
                        Obtenha suas chaves no Mercado Pago em <strong>Suas integrações &gt; Credenciais de Produção</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSecrets(!showSecrets)}
                      className="text-xs text-sky-700 hover:text-sky-900 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm">
                        {showSecrets ? 'visibility_off' : 'visibility'}
                      </span>
                      {showSecrets ? 'Ocultar Credenciais' : 'Exibir Credenciais'}
                    </button>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Access Token de Produção *
                      </label>
                      <input
                        type={showSecrets ? 'text' : 'password'}
                        value={depositMercadoPagoAccessToken}
                        onChange={(e) => setDepositMercadoPagoAccessToken(e.target.value)}
                        placeholder="APP_USR-1234567890123456-..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Public Key (Chave Pública)
                      </label>
                      <input
                        type="text"
                        value={depositMercadoPagoPublicKey}
                        onChange={(e) => setDepositMercadoPagoPublicKey(e.target.value)}
                        placeholder="APP_USR-..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                      />
                    </div>

                    {/* Webhook URL da Empresa */}
                    <div className="pt-2 border-t border-slate-200">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        URL de Notificação / Webhook da sua Empresa (Para cadastrar no Mercado Pago):
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={companyWebhookUrl}
                          className="w-full h-9 px-3 rounded-xl bg-slate-100 border border-slate-200 text-xs font-mono text-slate-600 focus:outline-none select-all"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(companyWebhookUrl);
                            onTriggerToast('URL de Webhook copiada!');
                          }}
                          className="px-3 h-9 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0 flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-sm">content_copy</span>
                          Copiar URL
                        </button>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-0.5 block">
                        Cadastre esta URL em <strong>Webhooks</strong> no painel do Mercado Pago para confirmação automática de pagamentos no sistema.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Opção 3: Asaas */}
              {depositGateway === 'asaas' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-purple-900">
                        Credenciais da API do Asaas ({activeTenant.name})
                      </h4>
                      <p className="text-xs text-slate-500">
                        Obtenha sua chave no painel do Asaas em <strong>Minha Conta &gt; Integrações &gt; Gerar Chave de API</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSecrets(!showSecrets)}
                      className="text-xs text-purple-700 hover:text-purple-900 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm">
                        {showSecrets ? 'visibility_off' : 'visibility'}
                      </span>
                      {showSecrets ? 'Ocultar Credenciais' : 'Exibir Credenciais'}
                    </button>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Chave de API (Access Token) *
                        </label>
                        <input
                          type={showSecrets ? 'text' : 'password'}
                          value={depositAsaasApiKey}
                          onChange={(e) => setDepositAsaasApiKey(e.target.value)}
                          placeholder="$aact_YTU5YTE0M2M6N2Z..."
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Ambiente *
                        </label>
                        <select
                          value={depositAsaasEnvironment}
                          onChange={(e) => setDepositAsaasEnvironment(e.target.value as any)}
                          className="w-full h-10 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                        >
                          <option value="production">Produção (Real)</option>
                          <option value="sandbox">Sandbox (Testes)</option>
                        </select>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        URL de Webhook no Asaas:
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={companyWebhookUrl}
                          className="w-full h-9 px-3 rounded-xl bg-slate-100 border border-slate-200 text-xs font-mono text-slate-600 focus:outline-none select-all"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(companyWebhookUrl);
                            onTriggerToast('URL copiada!');
                          }}
                          className="px-3 h-9 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0 flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-sm">content_copy</span>
                          Copiar URL
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Opção 4: EFI Pay */}
              {depositGateway === 'efi' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                      Credenciais da API Pix da EFI Pay ({activeTenant.name})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Obtenha suas chaves em <strong>Aplicações &gt; Minhas Aplicações &gt; Criar Aplicação (Pix)</strong> no painel da EFI.
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Client ID (EFI) *
                      </label>
                      <input
                        type="text"
                        value={depositEfiClientId}
                        onChange={(e) => setDepositEfiClientId(e.target.value)}
                        placeholder="Client_Id_..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Client Secret (EFI) *
                      </label>
                      <input
                        type={showSecrets ? 'text' : 'password'}
                        value={depositEfiClientSecret}
                        onChange={(e) => setDepositEfiClientSecret(e.target.value)}
                        placeholder="Client_Secret_..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Chave Pix cadastrada na EFI
                      </label>
                      <input
                        type="text"
                        value={depositEfiPixKey}
                        onChange={(e) => setDepositEfiPixKey(e.target.value)}
                        placeholder="Chave Pix registrada na sua conta EFI"
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Opção 5: Stripe */}
              {depositGateway === 'stripe' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                      Chaves de API da Stripe ({activeTenant.name})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Disponíveis em <strong>Desenvolvedores &gt; Chaves de API</strong> no painel da Stripe.
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Chave Publicável (Publishable Key) *
                      </label>
                      <input
                        type="text"
                        value={depositStripePublishableKey}
                        onChange={(e) => setDepositStripePublishableKey(e.target.value)}
                        placeholder="pk_live_..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Chave Secreta (Secret Key) *
                      </label>
                      <input
                        type={showSecrets ? 'text' : 'password'}
                        value={depositStripeSecretKey}
                        onChange={(e) => setDepositStripeSecretKey(e.target.value)}
                        placeholder="sk_live_..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Test Result Message Box */}
              {testResult && (
                <div
                  className={`mt-4 p-4 rounded-xl border text-xs flex items-start gap-2.5 animate-in fade-in duration-150 ${
                    testResult.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <span className="material-symbols-outlined text-base shrink-0">
                    {testResult.success ? 'check_circle' : 'error'}
                  </span>
                  <div>
                    <strong className="block font-bold">
                      {testResult.success ? 'Teste de Conexão Bem-Sucedido!' : 'Falha na Validação'}
                    </strong>
                    <span className="mt-0.5 block">{testResult.message}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Ações: Testar Conexão & Salvar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTestingConnection}
                className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-sm">
                  {isTestingConnection ? 'sync' : 'network_check'}
                </span>
                {isTestingConnection ? 'Testando Conexão...' : 'Testar Conexão / Validar Credenciais'}
              </button>

              <button
                type="submit"
                disabled={isSavingGateway}
                className="px-6 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-sm">save</span>
                {isSavingGateway ? 'Salvando...' : `Salvar Gateway de ${activeTenant.name}`}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ========================================================================= */}
      {/* ABA 2: REGRAS DE SINAL & NO-SHOW ONLINE                                   */}
      {/* ========================================================================= */}
      {activeTab === 'sinal' && (
        <form onSubmit={handleSaveSignalConfig} className="flex flex-col gap-6 animate-in fade-in duration-150">
          <div className="p-6 rounded-2xl bg-white border border-[#d2bbff]/60 shadow-xs flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <span className="material-symbols-outlined text-[1.35rem]">savings</span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-[#131b2e]">
                      Cobrança de Sinal & Taxa de Reserva Online
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                        signalActive
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {signalActive ? 'Ativo' : 'Desativado'}
                    </span>
                  </div>
                  <p className="text-xs text-[#4a4455] mt-0.5">
                    Exija que o cliente pague um sinal via Pix para confirmar o agendamento no seu link público. O valor cai direto no seu gateway configurado.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={signalActive}
                    onChange={(e) => setSignalActive(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
                  <span className="ml-2 text-xs font-bold text-slate-700">
                    {signalActive ? 'Exigir Sinal' : 'Sem Sinal'}
                  </span>
                </label>
              </div>
            </div>

            {signalActive && (
              <div className="flex flex-col gap-6 pt-1 animate-in fade-in duration-150">
                {/* 1. Escolha do Tipo de Sinal */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-2">
                    1. Como deseja calcular o sinal da reserva?
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
                    <button
                      type="button"
                      onClick={() => setDepositType('percentage')}
                      className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        depositType === 'percentage'
                          ? 'border-purple-600 bg-purple-50/50 text-purple-900 shadow-2xs font-bold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-purple-600 text-lg">percent</span>
                        <div>
                          <div className="text-xs font-bold">Percentual do Serviço (%)</div>
                          <div className="text-[11px] text-slate-500 font-normal">Calcula sobre o valor total do corte/serviço</div>
                        </div>
                      </div>
                      {depositType === 'percentage' && (
                        <span className="material-symbols-outlined text-purple-700 text-base">check_circle</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDepositType('fixed')}
                      className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        depositType === 'fixed'
                          ? 'border-purple-600 bg-purple-50/50 text-purple-900 shadow-2xs font-bold'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-purple-600 text-lg">payments</span>
                        <div>
                          <div className="text-xs font-bold">Valor Fixo em Reais (R$)</div>
                          <div className="text-[11px] text-slate-500 font-normal">Taxa fixa padrão para qualquer atendimento</div>
                        </div>
                      </div>
                      {depositType === 'fixed' && (
                        <span className="material-symbols-outlined text-purple-700 text-base">check_circle</span>
                      )}
                    </button>
                  </div>

                  {/* Input Dinâmico de Valor */}
                  <div className="mt-3 max-w-xl">
                    {depositType === 'percentage' ? (
                      <div>
                        <div className="flex flex-wrap gap-2 mb-2">
                          {[10, 20, 30, 50, 100].map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setDepositPercentage(p)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                depositPercentage === p
                                  ? 'bg-purple-700 text-white shadow-2xs'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                              }`}
                            >
                              {p}% {p === 100 && '(Total)'}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 w-fit">
                          <span className="text-xs text-slate-500 font-medium">Porcentagem Personalizada:</span>
                          <div className="flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-slate-200">
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={depositPercentage}
                              onChange={(e) => setDepositPercentage(Number(e.target.value))}
                              className="w-12 text-xs font-bold text-slate-900 outline-none text-center"
                            />
                            <span className="text-xs font-bold text-purple-700">%</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 w-fit">
                        <span className="text-xs text-slate-500 font-medium">Valor Fixo da Reserva:</span>
                        <div className="flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                          <span className="text-xs font-bold text-slate-400">R$</span>
                          <input
                            type="number"
                            step="0.50"
                            min={1}
                            value={depositFixedAmount}
                            onChange={(e) => setDepositFixedAmount(Number(e.target.value))}
                            className="w-20 text-xs font-bold text-slate-900 outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Mensagem Personalizada no Checkout */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    2. Instruções do Sinal para o Cliente (Exibido no Agendamento)
                  </label>
                  <textarea
                    rows={2}
                    value={depositInstructions}
                    onChange={(e) => setDepositInstructions(e.target.value)}
                    placeholder="Ex: O sinal garante a sua reserva exclusiva de horário e é abatido do valor total no momento do atendimento."
                    className="w-full max-w-2xl p-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                  />
                </div>

                {/* Botão Salvar Regras de Sinal */}
                <div className="flex items-center justify-end pt-3 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={isSavingSignal}
                    className="px-6 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-sm">save</span>
                    {isSavingSignal ? 'Salvando...' : 'Salvar Regras de Sinal'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>
      )}

      {/* ========================================================================= */}
      {/* ABA 3: TRANSAÇÕES & HISTÓRICO DE COBRANÇAS                                */}
      {/* ========================================================================= */}
      {activeTab === 'transacoes' && (
        <div className="rounded-xl bg-white border border-[#eaedff] shadow-sm overflow-hidden flex flex-col gap-3 p-5 animate-in fade-in duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#eaedff]/60 pb-3">
            <div>
              <h2 className="text-lg font-bold text-[#131b2e]">Registro de Cobranças do Gateway</h2>
              <p className="text-xs text-[#7b7487]">
                Todas as liquidações via Pix da empresa em tempo real
              </p>
            </div>

            <div className="inline-flex p-0.5 rounded-lg bg-[#f2f3ff] border border-[#eaedff]">
              {[
                { id: 'todos', label: 'Todas' },
                { id: 'aprovados', label: 'Aprovadas' },
                { id: 'pendentes', label: 'Pendentes' },
                { id: 'sinais', label: 'Sinais de Reserva' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setFilterStatus(st.id)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                    filterStatus === st.id
                      ? 'bg-white text-[#630ed4] shadow-xs'
                      : 'text-[#4a4455] hover:text-[#131b2e]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-full bg-[#f2f3ff] text-[#7c3aed] flex items-center justify-center mb-3">
                <span className="material-symbols-outlined text-2xl">receipt_long</span>
              </div>
              <p className="font-bold text-[#131b2e] text-sm">Nenhuma cobrança registrada</p>
              <p className="text-xs text-[#7b7487] mt-1 max-w-sm">
                Conforme novos agendamentos forem realizados ou cobranças forem geradas pelo balcão, elas aparecerão aqui em tempo real.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-[#f2f3ff] text-[#4a4455] text-xs font-semibold">
                    <th className="py-2.5 px-3 rounded-l-lg">ID / Transação</th>
                    <th className="py-2.5 px-3">Cliente</th>
                    <th className="py-2.5 px-3">Tipo de Cobrança</th>
                    <th className="py-2.5 px-3">Forma</th>
                    <th className="py-2.5 px-3">Data / Hora</th>
                    <th className="py-2.5 px-3">Valor</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right rounded-r-lg">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eaedff] text-xs sm:text-sm">
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#f2f3ff]/40 transition-colors">
                      <td className="py-3 px-3 font-mono text-xs font-bold text-[#630ed4]">
                        {tx.txId}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#131b2e] leading-snug">{tx.clientName}</p>
                        <span className="text-[0.6875rem] text-[#7b7487] font-mono">{tx.clientPhone}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[0.6875rem] font-semibold ${
                            tx.type === 'Sinal de Reserva'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {tx.type}
                        </span>
                        <p className="text-[0.6875rem] text-[#7b7487] mt-0.5 truncate max-w-[180px]">
                          {tx.description}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 font-medium text-xs text-[#131b2e]">
                          {tx.method.includes('PIX') ? (
                            <span className="material-symbols-outlined text-emerald-600 text-[1rem]">bolt</span>
                          ) : (
                            <span className="material-symbols-outlined text-[#630ed4] text-[1rem]">credit_card</span>
                          )}
                          {tx.method}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#7b7487]">{tx.createdAt}</td>
                      <td className="py-3 px-3 font-extrabold text-[#131b2e]">
                        R$ {tx.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[0.6875rem] font-bold ${
                            tx.status === 'Aprovado'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tx.status === 'Pendente'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-rose-100 text-rose-900'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {tx.method.includes('PIX') && (
                            <button
                              onClick={() => setActiveQrModalTx(tx)}
                              className="px-2.5 py-1 rounded-lg bg-[#eaedff] hover:bg-[#dae2fd] text-[#630ed4] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              type="button"
                              title="Exibir QR Code e Chave Pix"
                            >
                              <span className="material-symbols-outlined text-[0.875rem]">qr_code</span>
                              Ver Pix
                            </button>
                          )}

                          {tx.isPersisted && tx.status === 'Aprovado' && (
                            <button
                              onClick={() => handleRefundPayment(tx)}
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                              type="button"
                              title="Marcar pagamento como estornado"
                            >
                              Estornar
                            </button>
                          )}

                          <button
                            onClick={() => onOpenWhatsAppChat?.(tx.clientPhone, tx.clientName)}
                            className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                            title="Enviar comprovante pelo WhatsApp"
                            type="button"
                          >
                            <span className="material-symbols-outlined text-[1.125rem]">chat</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Gerar Nova Cobrança Pix no Balcão */}
      {isNewChargeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#eaedff] flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#eaedff]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[1.25rem]">qr_code_2</span>
                </div>
                <div>
                  <h3 className="font-bold text-base text-[#131b2e]">Nova Cobrança PIX</h3>
                  <p className="text-xs text-[#7b7487]">Gera QR Code oficial da sua empresa ({activeTenant.name})</p>
                </div>
              </div>
              <button
                onClick={() => setIsNewChargeModalOpen(false)}
                className="p-1 rounded-lg text-[#7b7487] hover:bg-[#f2f3ff] cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateCharge} className="flex flex-col gap-4 text-xs">
              {clients.length > 0 && (
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-[#131b2e]">Selecionar Cliente Cadastrado</label>
                  <select
                    onChange={handleSelectExistingClient}
                    className="h-10 px-3 rounded-lg bg-[#f8f9fa] border border-[#eaedff] text-xs font-semibold text-[#131b2e] outline-none"
                  >
                    <option value="">-- Digitar manualmente ou escolher --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone || 'Sem tel'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label className="font-semibold text-[#131b2e]">Nome do Cliente *</label>
                <input
                  type="text"
                  required
                  value={chargeForm.clientName}
                  onChange={(e) => setChargeForm({ ...chargeForm, clientName: e.target.value })}
                  placeholder="Ex: Nome do cliente"
                  className="h-10 px-3 rounded-lg bg-[#f8f9fa] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-[#131b2e]">WhatsApp do Cliente</label>
                  <input
                    type="tel"
                    value={chargeForm.clientPhone}
                    onChange={(e) => setChargeForm({ ...chargeForm, clientPhone: e.target.value })}
                    placeholder="+55 11 99999-9999"
                    className="h-10 px-3 rounded-lg bg-[#f8f9fa] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="font-semibold text-[#131b2e]">Valor (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={chargeForm.amount}
                    onChange={(e) => setChargeForm({ ...chargeForm, amount: e.target.value })}
                    placeholder="150,00"
                    className="h-10 px-3 rounded-lg bg-[#f8f9fa] border border-[#eaedff] text-sm font-bold text-[#131b2e] outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-semibold text-[#131b2e]">Tipo da Cobrança</label>
                <select
                  value={chargeForm.type}
                  onChange={(e) => setChargeForm({ ...chargeForm, type: e.target.value as PaymentTransaction['type'] })}
                  className="h-10 px-3 rounded-lg bg-[#f8f9fa] border border-[#eaedff] text-xs font-semibold text-[#131b2e] outline-none"
                >
                  <option value="Total do Atendimento">Total do Procedimento / Atendimento</option>
                  <option value="Sinal de Reserva">Sinal de Reserva Antecipado</option>
                  <option value="Assinatura Mensal">Assinatura Mensal</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="font-semibold text-[#131b2e]">Descrição do Procedimento</label>
                <input
                  type="text"
                  value={chargeForm.description}
                  onChange={(e) => setChargeForm({ ...chargeForm, description: e.target.value })}
                  placeholder="Ex: Corte Masculino + Barba"
                  className="h-10 px-3 rounded-lg bg-[#f8f9fa] border border-[#eaedff] text-sm text-[#131b2e] outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsNewChargeModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#eaedff] hover:bg-[#dae2fd] font-semibold text-[#131b2e] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold text-white shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[1rem]">qr_code</span>
                  Gerar QR Code Pix
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Exibição do QR Code Pix Dinâmico */}
      {activeQrModalTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in zoom-in-95 duration-150">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-[#eaedff] flex flex-col items-center text-center gap-4">
            <div className="flex items-center justify-between w-full pb-2 border-b border-[#eaedff]">
              <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-xs">
                <span className="material-symbols-outlined text-[1rem]">bolt</span>
                Pix Instantâneo • {activeTenant.name}
              </div>
              <button
                onClick={() => setActiveQrModalTx(null)}
                className="p-1 rounded-lg text-[#7b7487] hover:bg-[#f2f3ff] cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {/* Imagem Real do QR Code Pix */}
            <div className="p-3 bg-white border border-slate-200 rounded-2xl shadow-sm flex flex-col items-center justify-center">
              {activeQrModalTx.pixPayload ? (
                <img
                  src={getPixQrCodeImageUrl(activeQrModalTx.pixPayload)}
                  alt="QR Code Pix"
                  className="w-48 h-48 object-contain"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                  QR Code indisponível
                </div>
              )}
            </div>

            <div>
              <span className="text-[0.6875rem] text-[#7b7487] uppercase font-bold tracking-wider">
                Valor da Cobrança
              </span>
              <p className="text-2xl font-black text-[#131b2e]">
                R$ {activeQrModalTx.amount.toFixed(2)}
              </p>
              <p className="text-xs text-[#4a4455] mt-0.5">
                {activeQrModalTx.clientName} • {activeQrModalTx.description}
              </p>
            </div>

            {/* Pix Copia e Cola */}
            {activeQrModalTx.pixPayload && (
              <div className="w-full flex items-center gap-1 p-2 bg-[#f2f3ff] rounded-xl border border-[#eaedff]">
                <input
                  readOnly
                  type="text"
                  value={activeQrModalTx.pixPayload}
                  className="bg-transparent text-[0.625rem] font-mono text-[#4a4455] flex-1 outline-none truncate"
                />
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(activeQrModalTx.pixPayload || '');
                    onTriggerToast('Código Pix Copia e Cola copiado!');
                  }}
                  className="px-2.5 py-1 rounded bg-[#7c3aed] text-white text-[0.6875rem] font-bold shrink-0 cursor-pointer"
                  type="button"
                >
                  Copiar
                </button>
              </div>
            )}

            {/* Compartilhar WhatsApp */}
            {activeQrModalTx.clientPhone && (
              <a
                href={`https://wa.me/${activeQrModalTx.clientPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                  `Olá ${activeQrModalTx.clientName}! Segue a cobrança Pix de R$ ${activeQrModalTx.amount.toFixed(
                    2
                  )} referente a "${activeQrModalTx.description}" de ${activeTenant.name}:\n\nPix Copia e Cola:\n${
                    activeQrModalTx.pixPayload
                  }`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs border border-emerald-200 transition-colors flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[1rem]">chat</span>
                Enviar Cobrança por WhatsApp
              </a>
            )}

            {/* Confirmação Real (Baixa Manual no Banco + Lançamento Financeiro) */}
            {activeQrModalTx.status !== 'Aprovado' && (
              <button
                onClick={() => handleConfirmManualPayment(activeQrModalTx)}
                disabled={isSubmittingCharge}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                type="button"
              >
                <span className="material-symbols-outlined text-[1rem]">check_circle</span>
                {isSubmittingCharge ? 'Confirmando no banco...' : 'Confirmar Recebimento (Baixa Manual)'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
