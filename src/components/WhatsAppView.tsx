import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useTenant } from '../context/TenantContext';
import { Client, Appointment } from '../types';
import {
  checkZapiStatus,
  sendZapiTextMessage,
  getDefaultZapiConfig,
  getZapiQrCode,
  disconnectZapi,
  autoConfigureTenantWebhook,
} from '../services/zapiService';
import {
  WhatsappTriggerItem,
  WhatsappLogItem,
  fetchWhatsappTriggersFromSupabase,
  upsertWhatsappTriggerInSupabase,
  fetchWhatsappLogsFromSupabase,
  createWhatsappLogInSupabase,
} from '../services/whatsappAutomationService';

interface WhatsAppViewProps {
  clients?: Client[];
  appointments?: Appointment[];
  onTriggerToast: (msg: string) => void;
  onOpenUpgradeModal?: () => void;
  activeChatPhone?: string;
  activeChatName?: string;
}

interface AutoTrigger {
  id: string;
  title: string;
  category: 'confirmacao' | 'lembrete' | 'pos' | 'reativacao' | 'sinal';
  timing: string;
  description: string;
  enabled: boolean;
  template: string;
}

export const WhatsAppView: React.FC<WhatsAppViewProps> = ({
  clients = [],
  appointments = [],
  onTriggerToast,
  onOpenUpgradeModal,
}) => {
  const { activeTenant, updateTenant } = useTenant();
  const isBasicPlan =
    activeTenant?.subscriptionStatus !== 'trial' &&
    (activeTenant?.currentPlan === 'starter' ||
      activeTenant?.plan?.toLowerCase() === 'bronze');
  const defaultZapi = getDefaultZapiConfig();
  const [activeTab, setActiveTab] = useState<'automacoes' | 'logs' | 'transmissao' | 'config'>('automacoes');
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isCheckingZapi, setIsCheckingZapi] = useState(false);

  // Z-API Configuration state (loaded from tenant settings or env defaults)
  const [zapiInstanceId, setZapiInstanceId] = useState(
    (activeTenant?.settings as any)?.zapiInstanceId || defaultZapi.instanceId
  );
  const [zapiToken, setZapiToken] = useState(
    (activeTenant?.settings as any)?.zapiToken || defaultZapi.token
  );
  const [zapiClientToken, setZapiClientToken] = useState(
    (activeTenant?.settings as any)?.zapiClientToken || defaultZapi.clientToken || ''
  );
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Modelo 1: Multi-Tenant WhatsApp Connection States (100% automatizado por empresa)
  const [isWhatsAppConnected, setIsWhatsAppConnected] = useState<boolean>(
    Boolean((activeTenant?.settings as any)?.whatsappConnected || (activeTenant?.settings as any)?.zapiConnected)
  );
  const [connectedPhone, setConnectedPhone] = useState<string>(
    (activeTenant?.settings as any)?.whatsappPhone || activeTenant?.ownerPhone || ''
  );
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrCodeImage, setQrCodeImage] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrConnectSuccess, setQrConnectSuccess] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const qrPollingRef = useRef<any>(null);

  // Live Test Modal state
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testCustomMessage, setTestCustomMessage] = useState(
    `Olá! Esta é uma mensagem de teste da *${activeTenant?.name || 'sua empresa'}* enviada com sucesso pela Z-API.`
  );
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Real connection state
  const isConfigured = Boolean(
    (zapiInstanceId || (activeTenant?.settings as any)?.zapiInstanceId) &&
    (zapiToken || (activeTenant?.settings as any)?.zapiToken)
  );

  // Broadcast / Mass Message State
  const [broadcastTarget, setBroadcastTarget] = useState<'todos' | 'inativos' | 'confirmados'>('todos');
  const [broadcastMessage, setBroadcastMessage] = useState(
    `Olá {cliente}! Passando para avisar que temos horários disponíveis para você na *${activeTenant?.name || 'nossa empresa'}*.\n\nAgende com facilidade pelo nosso link: ${window.location.origin}/agendar/${activeTenant?.slug || 'empresa'}`
  );
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);

  // Default triggers template builder
  const buildDefaultTriggers = (): WhatsappTriggerItem[] => [
    {
      id: 'trig-confirm',
      title: 'Confirmação Imediata de Agendamento',
      category: 'confirmacao',
      timing: 'Instantâneo no Agendamento',
      description: 'Disparado no momento exato em que o cliente ou atendente registra um agendamento.',
      enabled: true,
      template: `Olá, {cliente}! 👋\n\nConfirmamos seu horário na *${activeTenant?.name || 'nossa empresa'}*:\n✂️ Procedimento: *{servico}*\n📅 Data: *{data}*\n⏰ Horário: *{horario}*\n💈 Especialista: *{profissional}*\n📍 Endereço: {endereco}\n\nTe aguardamos com pontualidade!`,
    },
    {
      id: 'trig-24h',
      title: 'Lembrete de Véspera (24h antes com Confirmação)',
      category: 'lembrete',
      timing: '1 dia antes às 09:00',
      description: 'Disparado 24h antes do horário para evitar faltas (no-show) e solicitar confirmação.',
      enabled: true,
      template: `Olá, {cliente}! Passando para lembrar do seu horário amanhã às *{horario}* para *{servico}* na *${activeTenant?.name || 'nossa empresa'}*.\n\nPor favor, responda com:\n👉 *1* para *CONFIRMAR PRESENÇA*\n👉 *2* para *REMARCAR HORÁRIO*\n\nNos vemos amanhã! 😉`,
    },
    {
      id: 'trig-2h',
      title: 'Lembrete de Turno (2 horas antes com Localização)',
      category: 'lembrete',
      timing: '2 horas antes do atendimento',
      description: 'Dispara com endereço completo e orientação para chegar com antecedência.',
      enabled: true,
      template: `Oi, {cliente}! Seu atendimento na *${activeTenant?.name || 'nossa empresa'}* é daqui a pouco, às *{horario}*.\n\n📍 Local: {endereco}\nRecomendamos chegar com 5 a 10 min de antecedência. Até breve! 🚀`,
    },
    {
      id: 'trig-sinal',
      title: 'Chave Pix para Reserva de Sinal',
      category: 'sinal',
      timing: 'Quando agendamento requer sinal',
      description: 'Envia a chave Pix da empresa e orientações para garantir a reserva do horário.',
      enabled: activeTenant?.settings?.allowSignalBooking ?? false,
      template: `Olá, {cliente}! Para confirmar a sua reserva na *${activeTenant?.name || 'nossa empresa'}* (sinal de {sinal_valor}), utilize nossa chave Pix oficial:\n\n🔑 Chave Pix: *{chave_pix}*\n\nPor favor, envie o comprovante por aqui assim que efetuar. Obrigado! 🙌`,
    },
    {
      id: 'trig-nps',
      title: 'Pós-Atendimento & Avaliação de Satisfação',
      category: 'pos',
      timing: '1 hora após concluir na grade',
      description: 'Dispara uma pesquisa de satisfação automática após o profissional marcar o atendimento como Concluído.',
      enabled: true,
      template: `Olá, {cliente}! Esperamos que tenha tido uma ótima experiência hoje na *${activeTenant?.name || 'nossa empresa'}* com {profissional}! ⭐\n\nDe 1 a 5 estrelas, como avalia seu atendimento?\nSua opinião nos ajuda a melhorar sempre!`,
    },
    {
      id: 'trig-reativacao',
      title: 'Campanha de Reativação (+30 dias sem retorno)',
      category: 'reativacao',
      timing: '30 dias após última visita',
      description: 'Identifica clientes que não agendam há mais de 1 mês e envia um convite com incentivo.',
      enabled: false,
      template: `Sentimos sua falta na *${activeTenant?.name || 'nossa empresa'}*, {cliente}! Que tal renovar seus cuidados esta semana?\n\nAgende seu horário com prioridade pelo link: {link_agendamento}`,
    },
  ];

  // Active Triggers persisted in Supabase (whatsapp_triggers)
  const [triggers, setTriggers] = useState<WhatsappTriggerItem[]>(buildDefaultTriggers);
  const [savingTriggerId, setSavingTriggerId] = useState<string | null>(null);

  // Real Dispatch Logs persisted in Supabase (whatsapp_logs)
  const [dispatchLogs, setDispatchLogs] = useState<WhatsappLogItem[]>([]);

  useEffect(() => {
    if (!activeTenant?.id) return;
    let cancelled = false;

    Promise.all([
      fetchWhatsappTriggersFromSupabase(activeTenant.id),
      fetchWhatsappLogsFromSupabase(activeTenant.id),
    ])
      .then(([savedTriggers, savedLogs]) => {
        if (cancelled) return;
        const defaults = buildDefaultTriggers();
        if (savedTriggers.length > 0) {
          const mapByKey = new Map(savedTriggers.map((t) => [t.id, t]));
          setTriggers(defaults.map((def) => mapByKey.get(def.id) || def));
        } else {
          setTriggers(defaults);
        }
        setDispatchLogs(savedLogs);
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error('Erro ao carregar automações e logs do WhatsApp:', err);
        onTriggerToast(err?.message || 'Erro ao carregar automações do WhatsApp do banco.');
      });

    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  // Handle Trigger Toggle (persists to Supabase whatsapp_triggers)
  const handleToggleTrigger = async (triggerId: string) => {
    if (!activeTenant?.id) return;
    const current = triggers.find((t) => t.id === triggerId);
    if (!current) return;

    const updatedTrigger: WhatsappTriggerItem = { ...current, enabled: !current.enabled };
    setTriggers((prev) => prev.map((t) => (t.id === triggerId ? updatedTrigger : t)));
    setSavingTriggerId(triggerId);

    try {
      await upsertWhatsappTriggerInSupabase(activeTenant.id, updatedTrigger);
      onTriggerToast(`Automação "${updatedTrigger.title}" ${updatedTrigger.enabled ? 'ativada' : 'pausada'} no banco de dados.`);
    } catch (err: any) {
      // Revert on failure
      setTriggers((prev) => prev.map((t) => (t.id === triggerId ? current : t)));
      onTriggerToast(err?.message || 'Erro ao salvar status do gatilho no banco.');
    } finally {
      setSavingTriggerId(null);
    }
  };

  // Handle Trigger Template Save to Supabase
  const handleSaveTriggerTemplate = async (trigger: WhatsappTriggerItem) => {
    if (!activeTenant?.id) return;
    setSavingTriggerId(trigger.id);
    try {
      await upsertWhatsappTriggerInSupabase(activeTenant.id, trigger);
      onTriggerToast(`Modelo "${trigger.title}" salvo no banco de dados!`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar modelo no banco de dados.');
    } finally {
      setSavingTriggerId(null);
    }
  };

  // Handle Trigger Template Edit
  const handleUpdateTemplate = (triggerId: string, newText: string) => {
    setTriggers((prev) =>
      prev.map((t) => (t.id === triggerId ? { ...t, template: newText } : t))
    );
  };

  // Insert Variable Token into Template
  const handleInsertToken = (triggerId: string, token: string) => {
    setTriggers((prev) =>
      prev.map((t) => {
        if (t.id === triggerId) {
          return { ...t, template: `${t.template} ${token}` };
        }
        return t;
      })
    );
    onTriggerToast(`Variável ${token} inserida. Clique em "Salvar Modelo" para gravar no banco.`);
  };

  // Format Dynamic Preview with Real Tenant & Client Data
  const formatTemplatePreview = (templateStr: string) => {
    const firstClient = clients[0] || (appointments[0] ? { name: appointments[0].clientName, phone: appointments[0].clientPhone } : { name: 'Nome do Cliente', phone: '' });
    const firstApt = appointments[0] || {
      service: 'Procedimento Escolhido',
      date: 'Data do Agendamento',
      time: '09:00',
      professional: 'Profissional Escolhido',
    };

    return templateStr
      .replace(/{cliente}/g, firstClient.name.split(' ')[0])
      .replace(/{servico}/g, firstApt.service || 'Serviço')
      .replace(/{data}/g, firstApt.date || 'Data')
      .replace(/{horario}/g, firstApt.time || 'Horário')
      .replace(/{profissional}/g, firstApt.professional || 'Profissional')
      .replace(/{endereco}/g, activeTenant?.address || 'Endereço da Empresa')
      .replace(/{chave_pix}/g, activeTenant?.settings?.pixKey || activeTenant?.ownerPhone || 'Chave Pix não configurada')
      .replace(/{sinal_valor}/g, activeTenant?.settings?.signalAmount ? `R$ ${activeTenant.settings.signalAmount.toFixed(2)}` : 'R$ 0,00')
      .replace(/{link_agendamento}/g, `${window.location.origin}/agendar/${activeTenant?.slug || 'empresa'}`);
  };

  // Save Z-API Config
  const handleSaveZapiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenant) return;
    setIsSavingConfig(true);
    try {
      await updateTenant(activeTenant.id, {
        settings: {
          ...activeTenant.settings,
          zapiInstanceId: zapiInstanceId.trim(),
          zapiToken: zapiToken.trim(),
          zapiClientToken: zapiClientToken.trim(),
        } as any,
      });
      setIsConfigModalOpen(false);
      onTriggerToast('Credenciais da Z-API salvas para este estabelecimento!');
    } catch (err) {
      onTriggerToast('Erro ao salvar credenciais.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  // Checagem silenciosa de status do WhatsApp da empresa ao montar
  useEffect(() => {
    let isMounted = true;
    checkZapiStatus({
      instanceId: zapiInstanceId,
      token: zapiToken,
      clientToken: zapiClientToken,
    })
      .then((res) => {
        if (!isMounted) return;
        if (res.connected) {
          setIsWhatsAppConnected(true);
          if (res.phone) setConnectedPhone(res.phone);
        } else {
          setIsWhatsAppConnected(false);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (qrPollingRef.current) clearInterval(qrPollingRef.current);
    };
  }, [zapiInstanceId, zapiToken, zapiClientToken]);

  // Abertura do modal do QR Code e geração em tempo real (Modelo 1)
  const handleOpenQrModal = async () => {
    setIsQrModalOpen(true);
    setQrConnectSuccess(false);
    setQrError(null);
    setQrLoading(true);
    setQrCodeImage(null);

    try {
      const res = await getZapiQrCode({
        instanceId: zapiInstanceId,
        token: zapiToken,
        clientToken: zapiClientToken,
      });

      if (res.connected) {
        setIsWhatsAppConnected(true);
        setQrConnectSuccess(true);
        setQrLoading(false);
        onTriggerToast('O WhatsApp desta empresa já está conectado e pronto!');
        return;
      }

      if (res.qrCodeImage) {
        setQrCodeImage(res.qrCodeImage);
        setQrLoading(false);

        // Polling para detectar automaticamente a leitura do QR Code pelo celular
        if (qrPollingRef.current) clearInterval(qrPollingRef.current);
        qrPollingRef.current = setInterval(async () => {
          try {
            const status = await checkZapiStatus({
              instanceId: zapiInstanceId,
              token: zapiToken,
              clientToken: zapiClientToken,
            });

            if (status.connected) {
              if (qrPollingRef.current) {
                clearInterval(qrPollingRef.current);
                qrPollingRef.current = null;
              }
              setIsWhatsAppConnected(true);
              if (status.phone) setConnectedPhone(status.phone);
              setQrConnectSuccess(true);

              // Auto-configura webhook da empresa em segundo plano (Modelo 1)
              if (activeTenant?.id) {
                autoConfigureTenantWebhook({
                  tenantId: activeTenant.id,
                  tenantSlug: activeTenant.slug,
                  webhookToken: activeTenant.webhookToken,
                  config: {
                    instanceId: zapiInstanceId,
                    token: zapiToken,
                    clientToken: zapiClientToken,
                  },
                }).catch(() => {});

                await updateTenant(activeTenant.id, {
                  settings: {
                    ...activeTenant.settings,
                    whatsappConnected: true,
                    whatsappPhone: status.phone || connectedPhone,
                  } as any,
                });

                onTriggerToast(`🎉 WhatsApp da ${activeTenant.name} conectado com sucesso!`);
              }
            }
          } catch (e) {}
        }, 3500);
      } else {
        setQrError(res.error || 'Não foi possível gerar o QR Code no momento.');
        setQrLoading(false);
      }
    } catch (err: any) {
      setQrError(err?.message || 'Falha de comunicação ao gerar QR Code.');
      setQrLoading(false);
    }
  };

  const handleCloseQrModal = () => {
    setIsQrModalOpen(false);
    if (qrPollingRef.current) {
      clearInterval(qrPollingRef.current);
      qrPollingRef.current = null;
    }
  };

  const handleDisconnectWhatsApp = async () => {
    if (!activeTenant) return;
    if (
      !window.confirm(
        `Deseja realmente desconectar o WhatsApp da ${activeTenant.name}? As confirmações automáticas e o robô de atendimento serão pausados até que um novo aparelho seja conectado.`
      )
    ) {
      return;
    }

    setIsDisconnecting(true);
    try {
      await disconnectZapi({
        instanceId: zapiInstanceId,
        token: zapiToken,
        clientToken: zapiClientToken,
      });

      setIsWhatsAppConnected(false);
      setConnectedPhone('');
      await updateTenant(activeTenant.id, {
        settings: {
          ...activeTenant.settings,
          whatsappConnected: false,
          whatsappPhone: '',
        } as any,
      });

      onTriggerToast('WhatsApp da empresa desconectado com sucesso.');
    } catch (err) {
      onTriggerToast('Erro ao desconectar WhatsApp.');
    } finally {
      setIsDisconnecting(false);
    }
  };

  // Real Status Check from Z-API
  const handleCheckZapiStatus = async () => {
    setIsCheckingZapi(true);
    try {
      const statusRes = await checkZapiStatus({
        instanceId: zapiInstanceId,
        token: zapiToken,
        clientToken: zapiClientToken,
      });

      if (statusRes.connected) {
        setIsWhatsAppConnected(true);
        if (statusRes.phone) setConnectedPhone(statusRes.phone);
        onTriggerToast(`WhatsApp Conectado com sucesso! Número ativo: ${statusRes.phone || 'Conectado'}`);
      } else {
        setIsWhatsAppConnected(false);
        onTriggerToast(`Status do WhatsApp: ${statusRes.message}`);
      }
    } catch (err: any) {
      onTriggerToast('Falha ao checar status na Z-API.');
    } finally {
      setIsCheckingZapi(false);
    }
  };

  // Open Direct WhatsApp Web for manual chats
  const openWhatsAppDirect = (phone: string, text: string) => {
    let cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) {
      onTriggerToast('Informe ou cadastre o telefone do cliente.');
      return;
    }
    if (!cleanPhone.startsWith('55') && (cleanPhone.length === 10 || cleanPhone.length === 11)) {
      cleanPhone = `55${cleanPhone}`;
    }
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  // Real Logs feed derived from real appointments in database
  const realLogs = useMemo(() => {
    const list: Array<{
      id: string;
      clientName: string;
      clientPhone: string;
      triggerTitle: string;
      service: string;
      dateTarget: string;
      status: string;
    }> = [];

    appointments.forEach((apt) => {
      list.push({
        id: `log-conf-${apt.id}`,
        clientName: apt.clientName,
        clientPhone: apt.clientPhone || '',
        triggerTitle: 'Confirmação de Agendamento',
        service: apt.service,
        dateTarget: `${apt.date} às ${apt.time}`,
        status: apt.status,
      });
    });

    return list;
  }, [appointments]);

  // Mass Broadcast Handler with Z-API Real Integration
  const handleSendBroadcast = async () => {
    if (!broadcastMessage.trim()) {
      onTriggerToast('Digite o texto da mensagem para transmitir.');
      return;
    }
    if (!isConfigured) {
      onTriggerToast('Configure suas credenciais da Z-API para disparar mensagens em massa automaticamente.');
      setIsConfigModalOpen(true);
      return;
    }

    if (clients.length === 0) {
      onTriggerToast('Nenhum cliente cadastrado para receber a transmissão.');
      return;
    }

    setIsSendingBroadcast(true);
    let sentCount = 0;

    try {
      for (const client of clients) {
        if (client.phone) {
          const personalized = broadcastMessage
            .replace(/{cliente}/g, client.name.split(' ')[0])
            .replace(/{empresa}/g, activeTenant?.name || 'nossa empresa');

          const res = await sendZapiTextMessage({
            phone: client.phone,
            message: personalized,
            config: {
              instanceId: zapiInstanceId,
              token: zapiToken,
              clientToken: zapiClientToken,
            },
          });

          if (res.success) {
            sentCount++;
          }

          if (activeTenant?.id) {
            createWhatsappLogInSupabase(activeTenant.id, {
              clientName: client.name,
              clientPhone: client.phone,
              triggerTitle: 'Transmissão em Massa',
              messagePreview: personalized,
              status: res.success ? 'enviado' : 'falha',
              providerMessageId: res.messageId,
              errorMessage: res.error,
            })
              .then((savedLog) => setDispatchLogs((prev) => [savedLog, ...prev]))
              .catch(() => {});
          }
        }
      }

      onTriggerToast(`Transmissão concluída! ${sentCount} mensagem(ns) enviada(s) com sucesso.`);
    } catch (err) {
      onTriggerToast('Erro durante a transmissão em massa.');
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const handleSendLiveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim()) {
      onTriggerToast('Informe o número de telefone de destino com DDD.');
      return;
    }

    setIsSendingTest(true);
    setTestResult(null);
    try {
      const res = await sendZapiTextMessage({
        phone: testPhone,
        message: testCustomMessage,
        config: {
          instanceId: zapiInstanceId,
          token: zapiToken,
          clientToken: zapiClientToken,
        },
      });

      if (res.success) {
        setTestResult({
          success: true,
          message: `Mensagem entregue com sucesso à Z-API! ID: ${res.messageId}`,
        });
        onTriggerToast('Mensagem de teste enviada com sucesso pelo WhatsApp!');
      } else {
        setTestResult({
          success: false,
          message: res.error || 'Falha ao entregar mensagem. Verifique se o QR Code do WhatsApp está conectado no painel z-api.io.',
        });
        onTriggerToast(res.error || 'Falha ao enviar mensagem de teste.');
      }

      if (activeTenant?.id) {
        createWhatsappLogInSupabase(activeTenant.id, {
          clientName: 'Teste Manual',
          clientPhone: testPhone,
          triggerTitle: 'Envio de Teste Z-API',
          messagePreview: testCustomMessage,
          status: res.success ? 'enviado' : 'falha',
          providerMessageId: res.messageId,
          errorMessage: res.error,
        })
          .then((savedLog) => setDispatchLogs((prev) => [savedLog, ...prev]))
          .catch(() => {});
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err?.message || 'Erro de conexão com o servidor da Z-API.',
      });
      onTriggerToast('Erro de conexão ao testar Z-API.');
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleSendSingleAppointmentNotification = async (apt: Appointment) => {
    if (!apt.clientPhone) {
      onTriggerToast(`O agendamento de ${apt.clientName} não possui telefone cadastrado.`);
      return;
    }

    const msg = triggers[0]?.template
      ? triggers[0].template
          .replace(/{cliente}/g, apt.clientName.split(' ')[0])
          .replace(/{servico}/g, apt.service)
          .replace(/{data}/g, apt.date)
          .replace(/{horario}/g, apt.time)
          .replace(/{profissional}/g, apt.professional)
          .replace(/{endereco}/g, activeTenant?.address || 'Unidade Principal')
          .replace(/{chave_pix}/g, activeTenant?.settings?.pixKey || '')
      : `Olá ${apt.clientName}! Confirmamos seu agendamento de ${apt.service} no dia ${apt.date} às ${apt.time} na ${activeTenant?.name || 'nossa empresa'}.`;

    try {
      const res = await sendZapiTextMessage({
        phone: apt.clientPhone,
        message: msg,
        config: {
          instanceId: zapiInstanceId,
          token: zapiToken,
          clientToken: zapiClientToken,
        },
      });

      if (res.success) {
        onTriggerToast(`Notificação enviada com sucesso para ${apt.clientName} via Z-API!`);
      } else {
        onTriggerToast(`Aviso Z-API: ${res.error || 'Verifique se o QR Code da Z-API está conectado.'}`);
      }

      if (activeTenant?.id) {
        createWhatsappLogInSupabase(activeTenant.id, {
          clientName: apt.clientName,
          clientPhone: apt.clientPhone,
          triggerTitle: 'Confirmação de Agendamento',
          messagePreview: msg,
          status: res.success ? 'enviado' : 'falha',
          providerMessageId: res.messageId,
          errorMessage: res.error,
        })
          .then((savedLog) => setDispatchLogs((prev) => [savedLog, ...prev]))
          .catch(() => {});
      }
    } catch (err) {
      onTriggerToast('Erro ao disparar notificação.');
    }
  };

  if (!activeTenant) {
    return (
      <div className="min-h-[280px] flex flex-col items-center justify-center p-6 text-center">
        <span className="material-symbols-outlined animate-spin text-[#7c3aed] text-3xl mb-2">sync</span>
        <p className="text-sm font-semibold text-[#131b2e]">Carregando configurações do WhatsApp...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full gap-6 pb-12">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-[#131b2e] tracking-tight">
              WhatsApp Pro & Automações
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                isWhatsAppConnected
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-sky-50 text-sky-800 border border-sky-200'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isWhatsAppConnected ? 'bg-emerald-500 animate-pulse' : 'bg-sky-500'}`} />
              {isWhatsAppConnected ? 'Automático Conectado' : 'Modo Manual Ativo (Grátis)'}
            </span>
          </div>
          <p className="text-sm text-[#4a4455]">
            Envie mensagens manualmente com 1 clique sem custo ou ative a automação opcional pelo WhatsApp da <strong>{activeTenant.name}</strong>.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (isBasicPlan && onOpenUpgradeModal) {
                onOpenUpgradeModal();
              } else {
                handleOpenQrModal();
              }
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[1.125rem]">
              {isBasicPlan ? 'workspace_premium' : 'qr_code_scanner'}
            </span>
            <span>{isBasicPlan ? 'Ativar Automático (Plano Pro)' : 'Conectar WhatsApp via QR Code'}</span>
          </button>

          {isWhatsAppConnected && (
            <>
              <button
                type="button"
                onClick={() => setIsTestModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[1.125rem]">bolt</span>
                Testar Envio Real
              </button>

              <button
                type="button"
                disabled={isCheckingZapi}
                onClick={handleCheckZapiStatus}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
              >
                <span className={`material-symbols-outlined text-[1.125rem] ${isCheckingZapi ? 'animate-spin' : ''}`}>sync</span>
                {isCheckingZapi ? 'Verificando...' : 'Verificar Status'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-2xs transition-colors cursor-pointer"
            title="Configurações Técnicas de Instância"
          >
            <span className="material-symbols-outlined text-[1.125rem] text-slate-500">settings</span>
            Avançado
          </button>
        </div>
      </div>

      {/* Modelo 1: Banner de Conexão Dedicada por Empresa */}
      {isWhatsAppConnected ? (
        <div className="p-6 rounded-3xl bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 text-white shadow-xl border border-emerald-500/20 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center font-bold text-3xl shrink-0 shadow-inner">
              <span className="material-symbols-outlined text-3xl">mark_chat_read</span>
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="font-extrabold text-lg text-white">WhatsApp Oficial Conectado & Ativo</h3>
                <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-400/30">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Modelo 1 • Número Próprio
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Empresa: <strong className="text-white">{activeTenant.name}</strong>
                {connectedPhone && (
                  <> &bull; Número do Celular: <strong className="font-mono text-emerald-300">{connectedPhone}</strong></>
                )}
                {' '}&bull; Confirmações de agendamento, lembretes de 24h e o chatbot WhatsApp operam diretamente por este chip.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handleOpenQrModal}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-md shadow-emerald-500/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-base">qr_code_2</span>
              <span>Conectar WhatsApp via QR Code</span>
            </button>
            <button
              type="button"
              disabled={isDisconnecting}
              onClick={handleDisconnectWhatsApp}
              className="px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-semibold border border-rose-400/30 transition-all cursor-pointer flex items-center gap-1.5"
              title="Desconectar este aparelho para conectar outro número"
            >
              <span className="material-symbols-outlined text-sm">power_settings_new</span>
              {isDisconnecting ? 'Desconectando...' : 'Desconectar'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="p-6 rounded-3xl bg-gradient-to-r from-purple-950 via-slate-900 to-indigo-950 text-white shadow-xl border border-purple-500/20 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-purple-500/20 border border-purple-400/40 text-purple-300 flex items-center justify-center font-bold text-3xl shrink-0 shadow-inner">
                <span className="material-symbols-outlined text-3xl">qr_code_scanner</span>
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="font-extrabold text-lg text-white">
                    Automatize seu WhatsApp e ganhe tempo todos os dias
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-400/20 text-purple-200 text-[10px] font-bold uppercase border border-purple-400/30">
                    {isBasicPlan ? 'Recurso Plano Pro' : 'Automação 24h • Número Próprio'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                  Conecte o WhatsApp da sua empresa em segundos via QR Code e coloque sua agenda no piloto automático:
                </p>
                <div className="flex flex-wrap gap-2 mt-2.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 text-[11px] font-semibold text-emerald-200">
                    <span className="material-symbols-outlined text-xs">check_circle</span>
                    Confirmações e lembretes automáticos (menos faltas)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 text-[11px] font-semibold text-purple-200">
                    <span className="material-symbols-outlined text-xs">smart_toy</span>
                    Chatbot 24h respondendo clientes mesmo fora do expediente
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 text-[11px] font-semibold text-sky-200">
                    <span className="material-symbols-outlined text-xs">bolt</span>
                    Boas-vindas e reativação de clientes no piloto automático
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (isBasicPlan && onOpenUpgradeModal) {
                    onOpenUpgradeModal();
                  } else {
                    handleOpenQrModal();
                  }
                }}
                className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-xs shadow-lg shadow-emerald-500/25 transition-all cursor-pointer flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">
                  {isBasicPlan ? 'workspace_premium' : 'qr_code_2'}
                </span>
                <span>{isBasicPlan ? 'Conhecer Plano Pro' : 'Conectar WhatsApp via QR Code'}</span>
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2.5">
              <span className="material-symbols-outlined text-sky-600 text-lg shrink-0">info</span>
              <span>
                <strong>Modo Manual sempre liberado (R$ 0):</strong> você não é obrigado a conectar a API agora. Use os modelos abaixo e os botões de WhatsApp na <strong>Agenda</strong> e em <strong>Clientes</strong> para enviar mensagens prontas em 1 clique pelo seu WhatsApp Web/App.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Real Data Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-white border border-[#eaedff] shadow-2xs">
          <span className="text-[11px] text-slate-500 font-semibold block">Agendamentos Registrados</span>
          <span className="text-xl font-extrabold text-slate-900 mt-1 block">
            {appointments.length}
          </span>
          <span className="text-[10px] text-slate-400">Total no banco de dados</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#eaedff] shadow-2xs">
          <span className="text-[11px] text-slate-500 font-semibold block">Clientes Cadastrados</span>
          <span className="text-xl font-extrabold text-slate-900 mt-1 block">
            {clients.length}
          </span>
          <span className="text-[10px] text-slate-400">Contatos salvos na empresa</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#eaedff] shadow-2xs">
          <span className="text-[11px] text-slate-500 font-semibold block">Gatilhos Ativos</span>
          <span className="text-xl font-extrabold text-purple-700 mt-1 block">
            {triggers.filter((t) => t.enabled).length} / {triggers.length}
          </span>
          <span className="text-[10px] text-slate-400">Regras de disparo configuradas</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#eaedff] shadow-2xs">
          <span className="text-[11px] text-slate-500 font-semibold block">Status da Automação</span>
          <span className="text-base font-extrabold text-emerald-700 mt-1 block flex items-center gap-1">
            <span className="material-symbols-outlined text-sm">bolt</span>
            {isConfigured ? 'Disparos Ativos' : 'Aguardando Z-API'}
          </span>
          <span className="text-[10px] text-slate-400">{isConfigured ? 'Pronto para automação' : 'Configuração pendente'}</span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start">
        <button
          type="button"
          onClick={() => setActiveTab('automacoes')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'automacoes'
              ? 'bg-white text-purple-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">rule</span>
          Régua de Gatilhos Automáticos ({triggers.filter((t) => t.enabled).length}/{triggers.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'logs'
              ? 'bg-white text-purple-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">history</span>
          Histórico de Agendamentos & Disparos ({realLogs.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('transmissao')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'transmissao'
              ? 'bg-white text-purple-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className="material-symbols-outlined text-[1.125rem]">campaign</span>
          Disparo em Massa / Transmissão
        </button>
      </div>

      {/* TAB 1: RÉGUA DE AUTOMAÇÕES E GATILHOS */}
      {activeTab === 'automacoes' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {triggers.map((trig) => (
              <div
                key={trig.id}
                className={`p-5 rounded-2xl bg-white border transition-all flex flex-col justify-between gap-4 shadow-sm ${
                  trig.enabled ? 'border-purple-200' : 'border-slate-200 opacity-70'
                }`}
              >
                <div>
                  {/* Top Header of the Trigger */}
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-sm text-slate-900">{trig.title}</h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            trig.enabled ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {trig.timing}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">{trig.description}</p>
                    </div>

                    {/* Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => handleToggleTrigger(trig.id)}
                      className={`w-12 h-6.5 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                        trig.enabled ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                      title={trig.enabled ? 'Desativar este disparo' : 'Ativar este disparo'}
                    >
                      <span
                        className={`w-5.5 h-5.5 rounded-full bg-white absolute top-0.5 transition-all shadow-xs ${
                          trig.enabled ? 'right-0.5' : 'left-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Variables Tag Bar */}
                  <div className="mb-2">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block mb-1">
                      Variáveis Dinâmicas Disponíveis:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {['{cliente}', '{servico}', '{data}', '{horario}', '{profissional}', '{endereco}', '{chave_pix}'].map(
                        (tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => handleInsertToken(trig.id, tag)}
                            className="px-2 py-0.5 rounded-md bg-purple-50 hover:bg-purple-100 text-purple-700 text-[10px] font-mono font-semibold transition-colors cursor-pointer border border-purple-200"
                            title={`Inserir ${tag}`}
                          >
                            + {tag}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Editable Template Textarea */}
                  <div className="relative">
                    <textarea
                      rows={4}
                      value={trig.template}
                      onChange={(e) => handleUpdateTemplate(trig.id, e.target.value)}
                      className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 leading-relaxed"
                    />
                  </div>

                  {/* Live WhatsApp Bubble Preview */}
                  <div className="mt-2.5 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
                    <span className="text-[10px] text-emerald-800 font-bold uppercase flex items-center gap-1 mb-1">
                      <span className="material-symbols-outlined text-xs">visibility</span>
                      Prévia formatada da mensagem:
                    </span>
                    <p className="text-xs text-slate-800 whitespace-pre-line font-sans leading-relaxed bg-white p-2.5 rounded-lg border border-emerald-100 shadow-2xs">
                      {formatTemplatePreview(trig.template)}
                    </p>
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 flex-wrap">
                  <span className="text-[11px] text-slate-500">
                    Gatilho: <strong>{trig.enabled ? 'Ativo na fila' : 'Pausado'}</strong>
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingTriggerId === trig.id}
                      onClick={() => handleSaveTriggerTemplate(trig)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-xs">save</span>
                      {savingTriggerId === trig.id ? 'Salvando...' : 'Salvar Modelo'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const msg = formatTemplatePreview(trig.template);
                        openWhatsAppDirect(activeTenant.ownerPhone || '', msg);
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 text-xs font-bold border border-emerald-200 transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-xs">send</span>
                      Testar no WhatsApp Web
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: LOGS DE AGENDAMENTOS & DISPAROS */}
      {activeTab === 'logs' && (
        <div className="space-y-4">
          {/* Histórico Real de Disparos Registrados no Banco */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Histórico Real de Disparos WhatsApp</h3>
                <p className="text-xs text-slate-500">
                  Mensagens enviadas pela {activeTenant.name} gravadas no banco de dados.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-purple-50 text-purple-700">
                {dispatchLogs.length} disparo(s) registrado(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                    <th className="py-3 px-4">Destinatário</th>
                    <th className="py-3 px-4">Tipo / Gatilho</th>
                    <th className="py-3 px-4">Mensagem</th>
                    <th className="py-3 px-4">Data / Hora</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dispatchLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Nenhum disparo registrado no banco ainda. Envie um teste, transmissão ou notificação de agendamento para ver aqui.
                      </td>
                    </tr>
                  ) : (
                    dispatchLogs.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {item.clientName}
                          <span className="block text-[11px] text-slate-400 font-mono font-normal">
                            {item.clientPhone}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-purple-800 font-medium">{item.triggerTitle}</td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={item.messagePreview}>
                          {item.messagePreview}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{item.createdAt}</td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              item.status === 'enviado'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                            title={item.errorMessage || ''}
                          >
                            {item.status === 'enviado' ? 'Enviado' : 'Falha'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fila de Agendamentos para Disparo Rápido */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900">Agendamentos & Notificações</h3>
              <p className="text-xs text-slate-500">
                Histórico de agendamentos reais da {activeTenant.name} vinculados à régua de comunicação.
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              {realLogs.length} agendamentos registrados
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <th className="py-3 px-4">Cliente</th>
                  <th className="py-3 px-4">Gatilho Vinculado</th>
                  <th className="py-3 px-4">Procedimento / Data</th>
                  <th className="py-3 px-4">Status do Agendamento</th>
                  <th className="py-3 px-4 text-right">Ações Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {realLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      Nenhum agendamento registrado no banco de dados ainda. Novos agendamentos aparecerão aqui automaticamente.
                    </td>
                  </tr>
                ) : (
                  realLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {log.clientName}
                        <span className="block text-[11px] text-slate-400 font-mono font-normal">
                          {log.clientPhone || 'Sem telefone'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-purple-800 font-medium">
                        {log.triggerTitle}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {log.service} ({log.dateTarget})
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                          {log.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const matchedApt = appointments.find((a) => `log-conf-${a.id}` === log.id);
                              if (matchedApt) {
                                handleSendSingleAppointmentNotification(matchedApt);
                              } else {
                                onTriggerToast('Disparando notificação Z-API...');
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-600 hover:text-white text-purple-700 font-bold text-[11px] transition-all cursor-pointer border border-purple-200"
                            title="Disparar mensagem real via Z-API"
                          >
                            Disparar Z-API
                          </button>
                          <button
                            type="button"
                            onClick={() => openWhatsAppDirect(log.clientPhone, `Olá, ${log.clientName.split(' ')[0]}!`)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 font-bold text-[11px] transition-all cursor-pointer border border-emerald-200"
                          >
                            WhatsApp Web
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* TAB 3: DISPARO EM MASSA / TRANSMISSÃO */}
      {activeTab === 'transmissao' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 max-w-3xl flex flex-col gap-5">
          <div>
            <h3 className="font-bold text-base text-slate-900">Transmissão de Campanha WhatsApp</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Envie comunicados ou promoções para seus clientes reais cadastrados.
            </p>
          </div>

          {/* Target Audience */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">Público Alvo:</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'todos', title: 'Todos os Clientes', count: clients.length },
                { id: 'inativos', title: 'Clientes Cadastrados', count: clients.length },
                { id: 'confirmados', title: 'Clientes com Agendamento', count: appointments.length },
              ].map((target) => (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => setBroadcastTarget(target.id as any)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    broadcastTarget === target.id
                      ? 'border-purple-600 bg-purple-50 text-purple-900 shadow-2xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700'
                  }`}
                >
                  <span className="font-bold text-xs block">{target.title}</span>
                  <span className="text-[11px] text-slate-500 mt-0.5 block">{target.count} cliente(s) no banco</span>
                </button>
              ))}
            </div>
          </div>

          {/* Broadcast Message Editor */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Mensagem da Campanha:</label>
            <textarea
              rows={5}
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/20 leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <span className="text-xs text-slate-500">
              {isConfigured ? 'Pronto para disparo via Z-API' : 'Requer configuração prévia da Z-API'}
            </span>

            <button
              type="button"
              disabled={isSendingBroadcast}
              onClick={handleSendBroadcast}
              className="px-6 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer"
            >
              {isSendingBroadcast ? (
                <span>Transmitindo...</span>
              ) : (
                <>
                  <span className="material-symbols-outlined text-sm">send</span>
                  <span>Iniciar Disparo da Campanha</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* MODAL: CREDENCIAIS DA Z-API */}
      {isConfigModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 flex flex-col gap-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                  <span className="material-symbols-outlined">settings_suggest</span>
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Configuração Real da Z-API</h3>
                  <p className="text-xs text-slate-500">Insira os dados obtidos no seu painel em z-api.io</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsConfigModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveZapiConfig} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ID da Instância (Instance ID):
                </label>
                <input
                  type="text"
                  required
                  value={zapiInstanceId}
                  onChange={(e) => setZapiInstanceId(e.target.value)}
                  placeholder="Ex: 3B128A99..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Token da Instância (Instance Token):
                </label>
                <input
                  type="password"
                  required
                  value={zapiToken}
                  onChange={(e) => setZapiToken(e.target.value)}
                  placeholder="Ex: 9A8B7C6D..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Client Token de Segurança (Opcional):
                </label>
                <input
                  type="password"
                  value={zapiClientToken}
                  onChange={(e) => setZapiClientToken(e.target.value)}
                  placeholder="Ex: F1E2D3C4..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                📌 <strong>Como obter:</strong> Crie sua conta em <a href="https://z-api.io" target="_blank" rel="noreferrer" className="text-purple-700 font-bold underline">z-api.io</a>, crie uma instância do WhatsApp, escaneie o QR Code e copie o <strong>Instance ID</strong> e o <strong>Token</strong> para colar aqui.
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsConfigModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingConfig}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                >
                  {isSavingConfig ? 'Salvando...' : 'Salvar Credenciais'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODAL: TESTE REAL DE DISPARO Z-API */}
      {isTestModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
                  <span className="material-symbols-outlined">bolt</span>
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Testar Envio Real Z-API</h3>
                  <p className="text-xs text-slate-500">Dispare uma mensagem instantânea para seu WhatsApp</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsTestModalOpen(false);
                  setTestResult(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSendLiveTest} className="flex flex-col gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Seu Número de WhatsApp (com DDD): *
                </label>
                <input
                  type="text"
                  required
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="Ex: 11999998888 ou 5511999998888"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mensagem de Teste:
                </label>
                <textarea
                  rows={3}
                  value={testCustomMessage}
                  onChange={(e) => setTestCustomMessage(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/20 resize-none"
                />
              </div>

              {testResult && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                    testResult.success
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-900 border border-amber-200'
                  }`}
                >
                  <span className="material-symbols-outlined text-base shrink-0">
                    {testResult.success ? 'check_circle' : 'error'}
                  </span>
                  <div className="leading-relaxed break-words">{testResult.message}</div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsTestModalOpen(false);
                    setTestResult(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={isSendingTest}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-sm">send</span>
                  {isSendingTest ? 'Disparando...' : 'Enviar Agora'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL MODELO 1: CONEXÃO AUTOMÁTICA VIA QR CODE */}
      {isQrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 flex flex-col gap-5 animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold">
                  <span className="material-symbols-outlined text-2xl">qr_code_scanner</span>
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Conectar WhatsApp da Empresa</h3>
                  <p className="text-xs text-slate-500">
                    Vincule o WhatsApp exclusivo de <strong className="text-slate-700">{activeTenant.name}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseQrModal}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {/* Sucesso Imediato */}
            {qrConnectSuccess ? (
              <div className="py-6 px-4 flex flex-col items-center text-center gap-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-inner animate-bounce">
                  <span className="material-symbols-outlined text-3xl">check_circle</span>
                </div>
                <div>
                  <h4 className="text-lg font-bold text-slate-900">WhatsApp Conectado com Sucesso!</h4>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    {connectedPhone ? (
                      <>Número pareado: <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">{connectedPhone}</span>. </>
                    ) : null}
                    O robô de atendimento, lembretes e confirmações já estão ativos e o webhook foi sincronizado automaticamente em segundo plano.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseQrModal}
                  className="mt-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  Concluir e Voltar
                </button>
              </div>
            ) : qrLoading ? (
              /* Carregando QR Code */
              <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-xs font-medium text-slate-600">
                  Gerando QR Code seguro para a empresa...
                </p>
                <span className="text-[11px] text-slate-400">Isso leva apenas alguns instantes</span>
              </div>
            ) : qrError ? (
              /* Erro ao gerar */
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex flex-col gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-rose-600 text-xl shrink-0">error</span>
                  <div>
                    <h5 className="font-bold text-xs text-rose-900">Não foi possível carregar o QR Code</h5>
                    <p className="text-xs text-rose-700 mt-0.5">{qrError}</p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-rose-200/60">
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseQrModal();
                      setIsConfigModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
                  >
                    Ver Credenciais Z-API
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenQrModal}
                    className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                  >
                    Tentar Novamente
                  </button>
                </div>
              </div>
            ) : qrCodeImage ? (
              /* Exibição do QR Code ativo */
              <div className="flex flex-col md:flex-row items-center gap-6 py-2">
                <div className="relative flex flex-col items-center">
                  <div className="p-3 bg-white rounded-2xl border-2 border-slate-200 shadow-lg relative group">
                    <img
                      src={qrCodeImage}
                      alt="QR Code WhatsApp"
                      className="w-48 h-48 rounded-lg object-contain"
                    />
                    {/* Indicador de leitura ao vivo */}
                    <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold shadow flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
                      <span>Aguardando leitura...</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenQrModal}
                    className="mt-4 text-[11px] font-semibold text-slate-500 hover:text-emerald-700 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-sm">refresh</span>
                    <span>Recarregar código</span>
                  </button>
                </div>

                <div className="flex-1 flex flex-col gap-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-400">
                    Instruções Rápidas:
                  </h4>
                  <ol className="flex flex-col gap-2.5 text-xs text-slate-600">
                    <li className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0">1</span>
                      <span>Abra o <strong>WhatsApp</strong> no celular da empresa.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0">2</span>
                      <span>Acesse <strong>Menu (ou Configurações)</strong> &gt; <strong>Aparelhos Conectados</strong>.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center justify-center shrink-0">3</span>
                      <span>Toque em <strong>Conectar um aparelho</strong> e aponte a câmera para o código ao lado.</span>
                    </li>
                  </ol>

                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100 text-[11px] text-emerald-900 leading-relaxed mt-1">
                    ✨ <strong>100% Automático (Modelo 1):</strong> Assim que a câmera ler o QR Code, seu sistema detecta na hora e ativa as automações e webhooks automaticamente!
                  </div>
                </div>
              </div>
            ) : null}

            {/* Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-sm text-slate-400">lock</span>
                Conexão criptografada de ponta a ponta
              </span>
              <button
                type="button"
                onClick={handleCloseQrModal}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
