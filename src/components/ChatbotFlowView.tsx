import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTenant } from '../context/TenantContext';
import {
  updateZapiWebhookReceived,
  getZapiWebhookEdgeFunctionUrl,
} from '../services/zapiService';
import {
  fetchChatbotFlowFromSupabase,
  upsertChatbotFlowInSupabase,
} from '../services/chatbotService';
import {
  ChatbotFlowConfig,
  ChatbotNode,
  ChatbotNodeType,
  ChatbotButton,
} from '../types';

interface ChatbotFlowViewProps {
  onTriggerToast: (msg: string) => void;
  onOpenUpgradeModal?: () => void;
}

interface SimulatorMessage {
  id: string;
  sender: 'user' | 'bot' | 'system';
  text: string;
  buttons?: ChatbotButton[];
  time: string;
}

// ==============================================================================
// MODELO GENÉRICO DE ATENDIMENTO PRÉ-DEFINIDO (DEFAULT FLOW)
// ==============================================================================
const createDefaultFlow = (tenantName: string, slug: string): ChatbotFlowConfig => {
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://servicosagenda.com.br';
  const bookingLink = `${hostOrigin}/agendar/${slug || 'empresa'}`;

  return {
    enabled: true,
    botName: 'Assistente Virtual',
    simulatedConversationsCount: 0,
    fallbackMessage: 'Desculpe, não entendi essa opção. Por favor, escolha uma das opções do menu ou digite "atendente" para falar com nossa equipe.',
    humanHandoffPhone: '+55 11 99999-9999',
    nodes: [
      {
        id: 'node-trigger',
        type: 'trigger',
        title: 'Início da Conversa (Gatilho)',
        x: 60,
        y: 180,
        content: 'Dispara quando o cliente envia qualquer saudação ou mensagem.',
        triggerKeywords: ['oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'agendar', 'horário', 'menu'],
        nextNodeId: 'node-welcome',
      },
      {
        id: 'node-welcome',
        type: 'message',
        title: 'Mensagem de Boas-Vindas',
        x: 420,
        y: 180,
        content: `Olá! Seja muito bem-vindo(a) à *${tenantName || 'nossa empresa'}*! ✨\nÉ um prazer ter você por aqui. Sou o assistente virtual da equipe e estou pronto para te atender de forma rápida.`,
        nextNodeId: 'node-menu',
      },
      {
        id: 'node-menu',
        type: 'menu',
        title: 'Menu Principal de Opções',
        x: 800,
        y: 120,
        content: 'Como posso te ajudar hoje? Escolha uma das opções abaixo:',
        buttons: [
          { id: 'btn-1', label: '📅 1. Agendar Horário Online', targetNodeId: 'node-booking' },
          { id: 'btn-2', label: '💇 2. Ver Procedimentos & Preços', targetNodeId: 'node-services' },
          { id: 'btn-3', label: '📍 3. Endereço & Horários', targetNodeId: 'node-location' },
          { id: 'btn-4', label: '👤 4. Falar com Atendente', targetNodeId: 'node-human' },
        ],
      },
      {
        id: 'node-booking',
        type: 'appointment_link',
        title: 'Link de Agendamento Online',
        x: 1240,
        y: 40,
        content: `Excelente escolha! 🌟\nVocê pode escolher o serviço, seu profissional de preferência e o melhor horário em tempo real pelo nosso link seguro:\n\n👉 ${bookingLink}\n\nLeva menos de 1 minuto e sua vaga fica confirmada instantaneamente na nossa agenda!`,
        nextNodeId: 'node-confirm',
      },
      {
        id: 'node-confirm',
        type: 'message',
        title: 'Confirmação e Lembrete',
        x: 1640,
        y: 40,
        content: 'Assim que você concluir a escolha no link, você receberá a confirmação aqui com todos os detalhes e o lembrete automático antes do horário!',
      },
      {
        id: 'node-services',
        type: 'message',
        title: 'Tabela de Serviços',
        x: 1240,
        y: 280,
        content: `Trabalhamos com profissionais qualificados e os melhores produtos do mercado.\n\nVocê pode conferir a lista completa de procedimentos, tempo de duração e valores atualizados diretamente pelo link:\n👉 ${bookingLink}\n\nDeseja garantir sua vaga agora?`,
        buttons: [
          { id: 'btn-serv-1', label: '📅 Sim, quero agendar agora', targetNodeId: 'node-booking' },
          { id: 'btn-serv-2', label: '👤 Falar com atendente', targetNodeId: 'node-human' },
        ],
      },
      {
        id: 'node-location',
        type: 'message',
        title: 'Localização & Horário',
        x: 1240,
        y: 520,
        content: `📍 *Endereço:*\n{endereco}\n\n⏰ *Horário de Funcionamento:*\n{horario_atendimento}\n\nEstacionamento no local e atendimento com hora marcada. Esperamos sua visita!`,
        buttons: [
          { id: 'btn-loc-1', label: '📅 Quero Agendar Meu Horário', targetNodeId: 'node-booking' },
          { id: 'btn-loc-2', label: '🔙 Voltar ao Menu Principal', targetNodeId: 'node-menu' },
        ],
      },
      {
        id: 'node-human',
        type: 'human_handoff',
        title: 'Transferência para Atendente',
        x: 1240,
        y: 740,
        content: 'Entendido! Estou notificando nossa equipe agora mesmo. Em alguns instantes um de nossos atendentes humanos continuará a conversa por aqui com você. Por favor, aguarde só um momento! 🙏',
      },
    ],
  };
};

export const ChatbotFlowView: React.FC<ChatbotFlowViewProps> = ({
  onTriggerToast,
  onOpenUpgradeModal,
}) => {
  const { activeTenant, updateTenant } = useTenant();
  const isBasicPlan =
    activeTenant?.subscriptionStatus !== 'trial' &&
    (activeTenant?.currentPlan === 'starter' ||
      activeTenant?.plan?.toLowerCase() === 'bronze');

  // Load flow from Supabase (chatbot_flows / activeTenant.settings) — zero localStorage
  const [flowConfig, setFlowConfig] = useState<ChatbotFlowConfig>(() => {
    if (activeTenant?.settings?.chatbotFlow?.nodes?.length) {
      return activeTenant.settings.chatbotFlow;
    }
    return createDefaultFlow(activeTenant?.name || 'nossa empresa', activeTenant?.slug || 'empresa');
  });

  const [isSaving, setIsSaving] = useState(false);
  const [undoStack, setUndoStack] = useState<ChatbotFlowConfig[]>([]);
  const [redoStack, setRedoStack] = useState<ChatbotFlowConfig[]>([]);
  const lastCommittedSnapshotRef = useRef<string>('');
  const lastCommittedConfigRef = useRef<ChatbotFlowConfig | null>(null);
  const isApplyingHistoryRef = useRef(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showSimulator, setShowSimulator] = useState<boolean>(true);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    description: string;
    details?: string[];
    confirmLabel: string;
    tone: 'purple' | 'amber' | 'rose';
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  // Webhook Modal & Z-API Sync State
  const [isWebhookModalOpen, setIsWebhookModalOpen] = useState(false);
  const [customHost, setCustomHost] = useState('');
  const [isSyncingWebhook, setIsSyncingWebhook] = useState(false);

  const handleSyncWebhookWithZapi = async () => {
    if (!activeTenant) return;
    setIsSyncingWebhook(true);
    try {
      const finalUrl = getZapiWebhookEdgeFunctionUrl(
        activeTenant.slug || activeTenant.id,
        activeTenant.webhookToken,
        customHost.trim() || undefined
      );

      const res = await updateZapiWebhookReceived({
        webhookUrl: finalUrl,
        config: {
          instanceId: (activeTenant.settings as any)?.zapiInstanceId,
          token: (activeTenant.settings as any)?.zapiToken,
          clientToken: (activeTenant.settings as any)?.zapiClientToken,
        },
      });

      if (res.success) {
        onTriggerToast('✅ Webhook do Chatbot sincronizado com sucesso na Z-API!');
      } else {
        onTriggerToast(`⚠️ ${res.error || 'Não foi possível sincronizar na Z-API automaticamente.'}`);
      }
    } catch (err: any) {
      onTriggerToast(`Erro: ${err?.message || 'Falha de comunicação com a Z-API'}`);
    } finally {
      setIsSyncingWebhook(false);
    }
  };

  // Canvas Pan & Zoom State
  const [zoom, setZoom] = useState<number>(0.75);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 16, y: 16 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hasAutoFittedRef = useRef(false);

  // Dragging a node in canvas
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const dragStartPosRef = useRef<{ mouseX: number; mouseY: number; nodeX: number; nodeY: number }>({
    mouseX: 0,
    mouseY: 0,
    nodeX: 0,
    nodeY: 0,
  });

  const canvasRef = useRef<HTMLDivElement>(null);

  // Sync state from Supabase chatbot_flows when tenant changes
  useEffect(() => {
    if (!activeTenant?.id) return;
    let cancelled = false;

    fetchChatbotFlowFromSupabase(activeTenant.id)
      .then((dbFlow) => {
        if (cancelled) return;
        let resolved: ChatbotFlowConfig;
        if (dbFlow && dbFlow.nodes.length > 0) {
          resolved = dbFlow;
        } else if (activeTenant.settings?.chatbotFlow?.nodes?.length) {
          resolved = activeTenant.settings.chatbotFlow;
        } else {
          resolved = createDefaultFlow(activeTenant.name || 'nossa empresa', activeTenant.slug || 'empresa');
        }
        isApplyingHistoryRef.current = true;
        setFlowConfig(resolved);
        lastCommittedConfigRef.current = resolved;
        lastCommittedSnapshotRef.current = JSON.stringify(resolved);
        setUndoStack([]);
        setRedoStack([]);
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error('Erro ao carregar fluxo do chatbot:', err);
        onTriggerToast(err?.message || 'Erro ao carregar fluxo do chatbot do banco de dados.');
      });

    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id, activeTenant?.name, activeTenant?.slug]);

  // Selected Node in Editor
  const selectedNode = useMemo(() => {
    return flowConfig.nodes.find((n) => n.id === selectedNodeId) || null;
  }, [flowConfig.nodes, selectedNodeId]);

  // Live Flow Validator (prevents broken/silent chatbot)
  const flowValidationIssues = useMemo<string[]>(() => {
    const issues: string[] = [];
    const nodeIds = new Set(flowConfig.nodes.map((n) => n.id));
    const triggers = flowConfig.nodes.filter((n) => n.type === 'trigger');

    if (triggers.length === 0) {
      issues.push('Falta um bloco de "Início da Conversa (Gatilho)" para ativar o robô.');
    } else if (!triggers.some((t) => t.nextNodeId && nodeIds.has(t.nextNodeId))) {
      issues.push('O bloco de Início (Gatilho) não está conectado a nenhuma mensagem seguinte.');
    }

    flowConfig.nodes.forEach((n) => {
      if (n.buttons && n.buttons.length > 0) {
        n.buttons.forEach((b) => {
          if (!b.targetNodeId || !nodeIds.has(b.targetNodeId)) {
            issues.push(`O botão "${b.label}" em "${n.title}" está sem bloco de destino conectado.`);
          }
        });
      }
    });

    return issues;
  }, [flowConfig.nodes]);

  // Grava histórico automático (com debounce de 350ms e pausa durante arraste) para Desfazer / Refazer
  useEffect(() => {
    if (draggingNodeId) return;

    const currentSerialized = JSON.stringify(flowConfig);

    if (isApplyingHistoryRef.current) {
      isApplyingHistoryRef.current = false;
      lastCommittedSnapshotRef.current = currentSerialized;
      lastCommittedConfigRef.current = flowConfig;
      return;
    }

    if (!lastCommittedSnapshotRef.current) {
      lastCommittedSnapshotRef.current = currentSerialized;
      lastCommittedConfigRef.current = flowConfig;
      return;
    }

    if (currentSerialized === lastCommittedSnapshotRef.current) return;

    const timer = setTimeout(() => {
      const prevConfig = lastCommittedConfigRef.current;
      if (prevConfig && JSON.stringify(prevConfig) !== currentSerialized) {
        setUndoStack((prev) => [...prev.slice(-29), prevConfig]);
        setRedoStack([]);
      }
      lastCommittedSnapshotRef.current = currentSerialized;
      lastCommittedConfigRef.current = flowConfig;
    }, 350);

    return () => clearTimeout(timer);
  }, [flowConfig, draggingNodeId]);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    isApplyingHistoryRef.current = true;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-29), flowConfig]);
    setFlowConfig(previous);
    lastCommittedConfigRef.current = previous;
    lastCommittedSnapshotRef.current = JSON.stringify(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    isApplyingHistoryRef.current = true;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-29), flowConfig]);
    setFlowConfig(next);
    lastCommittedConfigRef.current = next;
    lastCommittedSnapshotRef.current = JSON.stringify(next);
  };

  const executeSaveFlow = async () => {
    if (!activeTenant) return;
    setIsSaving(true);
    try {
      const savedFlow = await upsertChatbotFlowInSupabase(activeTenant.id, flowConfig);

      await updateTenant(activeTenant.id, {
        settings: {
          ...activeTenant.settings,
          chatbotFlow: savedFlow,
        },
      });

      isApplyingHistoryRef.current = true;
      setFlowConfig(savedFlow);
      lastCommittedConfigRef.current = savedFlow;
      lastCommittedSnapshotRef.current = JSON.stringify(savedFlow);
      onTriggerToast(`Fluxo do Chatbot para "${activeTenant.name}" salvo no banco de dados!`);
    } catch (err: any) {
      console.error(err);
      onTriggerToast(err?.message || 'Erro ao persistir fluxo do chatbot no banco de dados.');
    } finally {
      setIsSaving(false);
    }
  };

  // Save Flow directly in Supabase (chatbot_flows + tenants.settings.chatbotFlow)
  const handleSaveFlow = async () => {
    if (!activeTenant) return;

    if (flowValidationIssues.length > 0) {
      setConfirmDialog({
        title: `Existem ${flowValidationIssues.length} pendência(s) no fluxo`,
        description:
          'Recomendamos corrigir os itens abaixo (ou clicar em "Restaurar Padrão") antes de salvar para evitar que algum botão fique sem resposta:',
        details: flowValidationIssues.slice(0, 4),
        confirmLabel: 'Salvar mesmo assim',
        tone: 'amber',
        onConfirm: executeSaveFlow,
      });
      return;
    }

    await executeSaveFlow();
  };

  const executeResetToDefault = async () => {
    const def = createDefaultFlow(activeTenant?.name || 'nossa empresa', activeTenant?.slug || 'empresa');
    setFlowConfig(def);
    setSelectedNodeId(null);
    handleFitToView(def.nodes);

    if (activeTenant) {
      setIsSaving(true);
      try {
        const savedFlow = await upsertChatbotFlowInSupabase(activeTenant.id, def);
        await updateTenant(activeTenant.id, {
          settings: {
            ...activeTenant.settings,
            chatbotFlow: savedFlow,
          },
        });
        isApplyingHistoryRef.current = true;
        setFlowConfig(savedFlow);
        lastCommittedConfigRef.current = savedFlow;
        lastCommittedSnapshotRef.current = JSON.stringify(savedFlow);
        setUndoStack((prev) => [...prev.slice(-29), flowConfig]);
        setRedoStack([]);
        onTriggerToast('Padrão de fábrica restaurado e salvo no banco com sucesso!');
      } catch (err: any) {
        onTriggerToast(err?.message || 'Padrão restaurado na tela; clique em Salvar Fluxo para gravar.');
      } finally {
        setIsSaving(false);
      }
    } else {
      onTriggerToast('Modelo padrão de fábrica restaurado com sucesso!');
    }
  };

  // Reset to default factory flow and save immediately in Supabase
  const handleResetToDefault = () => {
    setConfirmDialog({
      title: 'Restaurar Padrão de Fábrica?',
      description:
        'Isso substitui o fluxo atual pelo modelo original completo e funcional da plataforma e já salva automaticamente no banco de dados.',
      confirmLabel: 'Sim, restaurar padrão',
      tone: 'purple',
      onConfirm: executeResetToDefault,
    });
  };

  // Fit entire flow nicely inside the visible canvas
  const handleFitToView = (nodesToFit: ChatbotNode[] = flowConfig.nodes) => {
    if (!canvasRef.current || nodesToFit.length === 0) {
      setZoom(0.75);
      setPan({ x: 20, y: 20 });
      return;
    }

    const rect = canvasRef.current.getBoundingClientRect();
    const canvasWidth = Math.max(320, rect.width);
    const canvasHeight = Math.max(320, rect.height);

    const NODE_WIDTH = 280;
    const ESTIMATED_NODE_HEIGHT = 240;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    nodesToFit.forEach((n) => {
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x + NODE_WIDTH > maxX) maxX = n.x + NODE_WIDTH;
      if (n.y + ESTIMATED_NODE_HEIGHT > maxY) maxY = n.y + ESTIMATED_NODE_HEIGHT;
    });

    const contentWidth = Math.max(1, maxX - minX);
    const contentHeight = Math.max(1, maxY - minY);
    const paddingX = 64;
    const paddingY = 84;

    const scaleX = (canvasWidth - paddingX * 2) / contentWidth;
    const scaleY = (canvasHeight - paddingY * 2) / contentHeight;
    const nextZoom = Math.min(1, Math.max(0.25, Math.min(scaleX, scaleY)));

    const centeredX = (canvasWidth - contentWidth * nextZoom) / 2 - minX * nextZoom;
    const centeredY = (canvasHeight - contentHeight * nextZoom) / 2 - minY * nextZoom;

    setZoom(Number(nextZoom.toFixed(2)));
    setPan({ x: Math.round(centeredX), y: Math.round(centeredY) });
  };

  useEffect(() => {
    if (!hasAutoFittedRef.current && flowConfig.nodes.length > 0 && canvasRef.current) {
      hasAutoFittedRef.current = true;
      handleFitToView(flowConfig.nodes);
    }
  }, [flowConfig.nodes.length]);

  const handleZoomBy = (delta: number) => {
    setZoom((z) => {
      const next = Math.min(1.8, Math.max(0.25, Number((z + delta).toFixed(2))));
      return next;
    });
  };

  const handleCanvasWheel = (e: React.WheelEvent) => {
    if (!canvasRef.current) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((prevZoom) => {
      const nextZoom = Math.min(1.8, Math.max(0.25, Number((prevZoom + delta).toFixed(2))));
      if (nextZoom === prevZoom) return prevZoom;

      const rect = canvasRef.current!.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      setPan((prevPan) => {
        const ratio = nextZoom / prevZoom;
        return {
          x: Math.round(cursorX - (cursorX - prevPan.x) * ratio),
          y: Math.round(cursorY - (cursorY - prevPan.y) * ratio),
        };
      });

      return nextZoom;
    });
  };

  // Node Drag Handlers (clicking a node only drags it; editing is opened via the pencil button)
  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    const node = flowConfig.nodes.find((n) => n.id === nodeId);
    if (!node) return;

    setDraggingNodeId(nodeId);
    dragStartPosRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      nodeX: node.x,
      nodeY: node.y,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (draggingNodeId) {
      const dx = (e.clientX - dragStartPosRef.current.mouseX) / zoom;
      const dy = (e.clientY - dragStartPosRef.current.mouseY) / zoom;

      setFlowConfig((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === draggingNodeId
            ? {
                ...n,
                x: Math.max(20, Math.round(dragStartPosRef.current.nodeX + dx)),
                y: Math.max(20, Math.round(dragStartPosRef.current.nodeY + dy)),
              }
            : n
        ),
      }));
    } else if (isPanning) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      panStartRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleCanvasMouseUp = () => {
    setDraggingNodeId(null);
    setIsPanning(false);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const isCanvasBackground =
      target === canvasRef.current ||
      target.dataset?.canvasBg === 'true' ||
      target.tagName === 'svg';

    if (isCanvasBackground) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  // Add new Node to Canvas
  const handleAddNode = (type: ChatbotNodeType) => {
    const newId = `node-${Date.now()}`;
    const titles: Record<ChatbotNodeType, string> = {
      trigger: 'Novo Gatilho de Palavra-chave',
      message: 'Nova Mensagem de Texto',
      menu: 'Novo Menu Interativo',
      appointment_link: 'Link de Agendamento Online',
      human_handoff: 'Transferir para Atendente',
      question: 'Pergunta / Coleta de Dado',
      delay: 'Espera (Digitando...)',
    };

    const initialContents: Record<ChatbotNodeType, string> = {
      trigger: 'Dispara quando o cliente envia palavras específicas.',
      message: 'Olá! Como posso ajudar você hoje?',
      menu: 'Por favor, selecione uma das opções abaixo:',
      appointment_link: 'Você pode escolher seu horário pelo nosso link oficial: {link_agendamento}',
      human_handoff: 'Aguarde um momento enquanto te transfiro para nossa equipe!',
      question: 'Qual é o seu nome completo?',
      delay: 'Aguardando 2 segundos com indicador de digitando...',
    };

    // Calculate position near visible center accounting for pan & zoom
    const spawnX = Math.max(20, Math.round((180 - pan.x) / zoom + Math.random() * 80));
    const spawnY = Math.max(20, Math.round((160 - pan.y) / zoom + Math.random() * 80));

    const newNode: ChatbotNode = {
      id: newId,
      type,
      title: titles[type],
      x: spawnX,
      y: spawnY,
      content: initialContents[type],
      buttons:
        type === 'menu'
          ? [
              { id: `btn-${Date.now()}-1`, label: 'Opção 1', targetNodeId: '' },
              { id: `btn-${Date.now()}-2`, label: 'Opção 2', targetNodeId: '' },
            ]
          : undefined,
      triggerKeywords: type === 'trigger' ? ['ajuda', 'suporte', 'atendimento'] : undefined,
    };

    setFlowConfig((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
    }));

    setSelectedNodeId(newId);
    onTriggerToast(`Bloco "${titles[type]}" adicionado ao fluxo!`);
  };

  // Delete Node (protects the last trigger node so the bot never breaks silently)
  const handleDeleteNode = (nodeId: string) => {
    const targetNode = flowConfig.nodes.find((n) => n.id === nodeId);
    const triggersCount = flowConfig.nodes.filter((n) => n.type === 'trigger').length;
    if (targetNode?.type === 'trigger' && triggersCount <= 1) {
      onTriggerToast('O bloco inicial (Gatilho) é obrigatório para o robô funcionar e não pode ser excluído.');
      return;
    }
    if (flowConfig.nodes.length <= 1) {
      onTriggerToast('O fluxo deve ter pelo menos um bloco.');
      return;
    }
    setFlowConfig((prev) => ({
      ...prev,
      nodes: prev.nodes
        .filter((n) => n.id !== nodeId)
        .map((n) => ({
          ...n,
          nextNodeId: n.nextNodeId === nodeId ? undefined : n.nextNodeId,
          buttons: n.buttons?.map((b) => (b.targetNodeId === nodeId ? { ...b, targetNodeId: '' } : b)),
        })),
    }));
    setSelectedNodeId(null);
    onTriggerToast('Bloco removido do fluxo.');
  };

  // Node Type styling and icons
  const getNodeBadge = (type: ChatbotNodeType) => {
    switch (type) {
      case 'trigger':
        return { label: 'Gatilho', bg: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: 'bolt' };
      case 'message':
        return { label: 'Mensagem', bg: 'bg-purple-100 text-purple-800 border-purple-300', icon: 'chat' };
      case 'menu':
        return { label: 'Menu de Opções', bg: 'bg-sky-100 text-sky-800 border-sky-300', icon: 'list_alt' };
      case 'appointment_link':
        return { label: 'Link Agendamento', bg: 'bg-indigo-100 text-indigo-800 border-indigo-300', icon: 'calendar_month' };
      case 'human_handoff':
        return { label: 'Atendente Humano', bg: 'bg-amber-100 text-amber-800 border-amber-300', icon: 'support_agent' };
      case 'question':
        return { label: 'Pergunta', bg: 'bg-rose-100 text-rose-800 border-rose-300', icon: 'help' };
      case 'delay':
        return { label: 'Espera / Delay', bg: 'bg-slate-100 text-slate-800 border-slate-300', icon: 'hourglass_top' };
    }
  };

  // Connections (Lines) between nodes
  const connectionLines = useMemo(() => {
    const lines: {
      id: string;
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      label?: string;
    }[] = [];

    const NODE_WIDTH = 280;
    const NODE_HEADER_HEIGHT = 44;

    flowConfig.nodes.forEach((sourceNode) => {
      // 1. Direct nextNodeId connection
      if (sourceNode.nextNodeId) {
        const target = flowConfig.nodes.find((n) => n.id === sourceNode.nextNodeId);
        if (target) {
          lines.push({
            id: `line-${sourceNode.id}-${target.id}`,
            startX: sourceNode.x + NODE_WIDTH,
            startY: sourceNode.y + NODE_HEADER_HEIGHT + 24,
            endX: target.x,
            endY: target.y + NODE_HEADER_HEIGHT + 24,
          });
        }
      }

      // 2. Button connections from menu
      if (sourceNode.buttons) {
        sourceNode.buttons.forEach((btn, idx) => {
          if (btn.targetNodeId) {
            const target = flowConfig.nodes.find((n) => n.id === btn.targetNodeId);
            if (target) {
              const buttonVerticalOffset = 110 + idx * 38;
              lines.push({
                id: `line-btn-${sourceNode.id}-${btn.id}-${target.id}`,
                startX: sourceNode.x + NODE_WIDTH,
                startY: sourceNode.y + buttonVerticalOffset,
                endX: target.x,
                endY: target.y + NODE_HEADER_HEIGHT + 24,
                label: btn.label.slice(0, 14),
              });
            }
          }
        });
      }
    });

    return lines;
  }, [flowConfig.nodes]);

  // ==============================================================================
  // SIMULADOR INTERATIVO WHATSAPP (TESTE EM TEMPO REAL DO FLUXO)
  // ==============================================================================
  const [chatMessages, setChatMessages] = useState<SimulatorMessage[]>([
    {
      id: 'sim-init',
      sender: 'bot',
      text: `Olá! Seja muito bem-vindo(a) à *${activeTenant?.name || 'nossa empresa'}*! ✨\nComo posso te ajudar hoje?`,
      buttons: [
        { id: 'sim-btn-1', label: '📅 1. Agendar Horário Online', targetNodeId: 'node-booking' },
        { id: 'sim-btn-2', label: '💇 2. Ver Procedimentos & Preços', targetNodeId: 'node-services' },
        { id: 'sim-btn-3', label: '📍 3. Endereço & Horários', targetNodeId: 'node-location' },
        { id: 'sim-btn-4', label: '👤 4. Falar com Atendente', targetNodeId: 'node-human' },
      ],
      time: 'Agora',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isBotTyping, setIsBotTyping] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Auto scroll chat
  useEffect(() => {
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [chatMessages, isBotTyping]);

  // Helper to replace variables in bot message
  const parseBotVariables = (text: string): string => {
    const hostOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://servicosagenda.com.br';
    const bookingLink = `${hostOrigin}/agendar/${activeTenant?.slug || 'empresa'}`;
    const open = activeTenant?.settings?.businessHours?.open || '08:00';
    const close = activeTenant?.settings?.businessHours?.close || '19:00';
    const endereco = activeTenant?.address || 'Endereço Comercial Central';

    return text
      .replace(/{empresa}/g, activeTenant?.name || 'nossa empresa')
      .replace(/{link_agendamento}/g, bookingLink)
      .replace(/{endereco}/g, endereco)
      .replace(/{horario_atendimento}/g, `Segunda a Sábado das ${open} às ${close}`)
      .replace(/{horarios}/g, `Segunda a Sábado das ${open} às ${close}`)
      .replace(/{nome_cliente}/g, 'Cliente');
  };

  // Bot response execution from target node
  const executeBotNode = (nodeId: string) => {
    const targetNode = flowConfig.nodes.find((n) => n.id === nodeId);
    if (!targetNode) return;

    setIsBotTyping(true);

    setTimeout(() => {
      setIsBotTyping(false);
      const parsedText = parseBotVariables(targetNode.content);

      setChatMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: parsedText,
          buttons: targetNode.buttons && targetNode.buttons.length > 0 ? targetNode.buttons : undefined,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);

      // If node has direct nextNodeId (sequential message without buttons)
      if (targetNode.nextNodeId && (!targetNode.buttons || targetNode.buttons.length === 0)) {
        setTimeout(() => {
          executeBotNode(targetNode.nextNodeId!);
        }, 1200);
      }
    }, 700);
  };

  // User click on button in simulator
  const handleSimulatorButtonClick = (button: ChatbotButton) => {
    setChatMessages((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: button.label,
        time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);

    if (button.targetNodeId) {
      executeBotNode(button.targetNodeId);
    } else {
      setTimeout(() => {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `bot-fallback-${Date.now()}`,
            sender: 'bot',
            text: 'Este botão ainda não tem um bloco conectado no fluxo. Edite o nó correspondente na tela para apontar para o próximo passo!',
            time: 'Agora',
          },
        ]);
      }, 500);
    }
  };

  // User sends text in simulator
  const handleSimulatorSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userText = chatInput.trim();
    setChatInput('');

    setChatMessages((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: userText,
        time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);

    // Check if matches any trigger keywords
    const lower = userText.toLowerCase();
    const triggerNode = flowConfig.nodes.find(
      (n) =>
        n.type === 'trigger' &&
        n.triggerKeywords?.some((k) => lower.includes(k.toLowerCase()))
    );

    if (triggerNode && triggerNode.nextNodeId) {
      executeBotNode(triggerNode.nextNodeId);
      return;
    }

    // Check if matches button labels
    let matchedButtonTarget: string | null = null;
    flowConfig.nodes.forEach((n) => {
      n.buttons?.forEach((b) => {
        if (lower.includes(b.label.toLowerCase()) || b.label.toLowerCase().includes(lower)) {
          matchedButtonTarget = b.targetNodeId;
        }
      });
    });

    if (matchedButtonTarget) {
      executeBotNode(matchedButtonTarget);
      return;
    }

    // Fallback: send welcome or fallback message
    setIsBotTyping(true);
    setTimeout(() => {
      setIsBotTyping(false);
      setChatMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: flowConfig.fallbackMessage || 'Como posso te ajudar hoje?',
          buttons: flowConfig.nodes.find((n) => n.id === 'node-menu')?.buttons,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }, 700);
  };

  // Reset simulator chat
  const handleResetSimulator = () => {
    const welcome = flowConfig.nodes.find((n) => n.id === 'node-welcome');
    const menu = flowConfig.nodes.find((n) => n.id === 'node-menu');

    setChatMessages([
      {
        id: 'sim-init',
        sender: 'bot',
        text: parseBotVariables(welcome?.content || `Olá! Bem-vindo à *${activeTenant?.name || 'nossa empresa'}*!`),
        buttons: menu?.buttons,
        time: 'Agora',
      },
    ]);
    onTriggerToast('Simulador reiniciado.');
  };

  if (!activeTenant) {
    return (
      <div className="min-h-[280px] flex flex-col items-center justify-center p-6 text-center">
        <span className="material-symbols-outlined animate-spin text-[#7c3aed] text-3xl mb-2">sync</span>
        <p className="text-sm font-semibold text-[#131b2e]">Carregando fluxo do chatbot...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full gap-4 pb-12 animate-in fade-in duration-200">
      {/* Header com Status & Ações Globais */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-xs">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <span className="material-symbols-outlined text-2xl">alt_route</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-[#131b2e] tracking-tight">
                  Chatbot WhatsApp • Construtor de Fluxos
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-300">
                  Estilo ManyChat
                </span>
              </div>
              <p className="text-xs text-[#7b7487] mt-0.5">
                Crie fluxos de atendimento visual clicando e arrastando blocos. Personalizado para a empresa <strong>{activeTenant.name}</strong>.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Switch Ativar/Desativar Chatbot */}
          <label className="relative inline-flex items-center cursor-pointer mr-2">
            <input
              type="checkbox"
              checked={flowConfig.enabled}
              onChange={(e) => setFlowConfig({ ...flowConfig, enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            <span className="ml-2 text-xs font-bold text-slate-700">
              {flowConfig.enabled ? 'Chatbot Ativo' : 'Chatbot Pausado'}
            </span>
          </label>

          <button
            type="button"
            onClick={() => {
              if (isBasicPlan && onOpenUpgradeModal) {
                onOpenUpgradeModal();
              } else {
                setIsWebhookModalOpen(true);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            title={
              isBasicPlan
                ? 'Disponível no Plano Pro — clique para ver planos'
                : 'Conectar fluxo ao WhatsApp Real (Opcional)'
            }
          >
            <span className="material-symbols-outlined text-sm text-emerald-600">
              {isBasicPlan ? 'workspace_premium' : 'sync_alt'}
            </span>
            {isBasicPlan ? 'Conectar WhatsApp Real (Pro)' : 'Conectar WhatsApp Real'}
          </button>

          <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="px-3 py-2 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed border-r border-slate-200"
              title="Desfazer última alteração"
            >
              <span className="material-symbols-outlined text-sm">undo</span>
              Desfazer
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="px-3 py-2 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Refazer alteração"
            >
              <span className="material-symbols-outlined text-sm">redo</span>
              Refazer
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetToDefault}
            disabled={isSaving}
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            title="Restaurar o fluxo original de fábrica (salva automaticamente)"
          >
            <span className="material-symbols-outlined text-sm">restart_alt</span>
            Restaurar Padrão
          </button>

          <button
            type="button"
            onClick={() => setShowSimulator(!showSimulator)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              showSimulator
                ? 'bg-purple-100 text-purple-800 border border-purple-300'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <span className="material-symbols-outlined text-sm">smartphone</span>
            {showSimulator ? 'Ocultar Celular' : 'Testar no Celular'}
          </button>

          <button
            type="button"
            onClick={handleSaveFlow}
            disabled={isSaving}
            className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">save</span>
            {isSaving ? 'Salvando...' : 'Salvar Fluxo'}
          </button>
        </div>
      </div>

      {/* Aviso claro: módulo opcional + oferta de fluxo sob medida pela equipe */}
      <div className="px-4 py-3 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2">
          <span className="material-symbols-outlined text-sky-600 text-base shrink-0">info</span>
          <span>
            {isBasicPlan ? (
              <>
                <strong>Recurso opcional do Plano Pro:</strong> teste o fluxo livremente no simulador ao lado. Para ativar no WhatsApp real, faça upgrade — e se errar alguma configuração, clique em <strong>Restaurar Padrão</strong> a qualquer momento.
              </>
            ) : (
              <>
                <strong>Módulo opcional e seguro:</strong> fique à vontade para personalizar os textos e blocos. Se algo sair do lugar, clique em <strong>Restaurar Padrão</strong> para voltar ao modelo original funcionando.
              </>
            )}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`https://wa.me/5531999999999?text=${encodeURIComponent(
              `Olá! Sou da empresa ${activeTenant.name} e gostaria de solicitar a criação de um fluxo personalizado de Chatbot WhatsApp com a equipe.`
            )}`}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-purple-50 text-[#630ed4] border border-purple-200 text-[11px] font-bold flex items-center gap-1 transition-colors"
            title="Contrate nossa equipe para montar um fluxo sob medida para seu negócio"
          >
            <span className="material-symbols-outlined text-sm">support_agent</span>
            Solicitar Fluxo Personalizado
          </a>
          {isBasicPlan && onOpenUpgradeModal && (
            <button
              type="button"
              onClick={onOpenUpgradeModal}
              className="px-3 py-1.5 rounded-lg bg-[#7c3aed] hover:bg-[#630ed4] text-white text-[11px] font-bold cursor-pointer"
            >
              Ver Planos
            </button>
          )}
        </div>
      </div>

      {/* Alerta inteligente de validação caso exista algum botão ou gatilho desconectado */}
      {flowValidationIssues.length > 0 && (
        <div className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-amber-600 text-base shrink-0 mt-0.5">warning</span>
            <div>
              <p className="font-bold">
                Atenção: {flowValidationIssues.length} ajuste(s) pendente(s) no fluxo
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                {flowValidationIssues[0]}
                {flowValidationIssues.length > 1 ? ` (+${flowValidationIssues.length - 1} outro aviso)` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetToDefault}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0 cursor-pointer"
          >
            Restaurar Padrão de Fábrica
          </button>
        </div>
      )}

      {/* Toolbar de Adição de Blocos (Add Nodes) */}
      <div className="bg-white p-3 rounded-2xl border border-[#eaedff] shadow-2xs flex items-center gap-2 flex-wrap">
        <span className="text-xs font-bold text-slate-700 px-2 flex items-center gap-1">
          <span className="material-symbols-outlined text-purple-600 text-base">add_circle</span>
          Adicionar Bloco ao Fluxo:
        </span>

        <button
          type="button"
          onClick={() => handleAddNode('message')}
          className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-semibold flex items-center gap-1.5 border border-purple-200 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm">chat</span>
          + Mensagem de Texto
        </button>

        <button
          type="button"
          onClick={() => handleAddNode('menu')}
          className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold flex items-center gap-1.5 border border-sky-200 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm">list_alt</span>
          + Menu com Botões
        </button>

        <button
          type="button"
          onClick={() => handleAddNode('appointment_link')}
          className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold flex items-center gap-1.5 border border-indigo-200 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm">calendar_month</span>
          + Link de Agendamento
        </button>

        <button
          type="button"
          onClick={() => handleAddNode('human_handoff')}
          className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold flex items-center gap-1.5 border border-amber-200 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm">support_agent</span>
          + Atendente Humano
        </button>

        <button
          type="button"
          onClick={() => handleAddNode('trigger')}
          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 border border-emerald-200 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm">bolt</span>
          + Palavra-Chave
        </button>

        {/* Zoom Controls */}
        <div className="ml-auto flex items-center gap-1 border-l border-slate-200 pl-3">
          <button
            type="button"
            onClick={() => handleZoomBy(-0.1)}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="Reduzir Zoom"
          >
            <span className="material-symbols-outlined text-base">zoom_out</span>
          </button>
          <span className="text-[11px] font-bold text-slate-600 w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomBy(0.1)}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            title="Aumentar Zoom"
          >
            <span className="material-symbols-outlined text-base">zoom_in</span>
          </button>
          <button
            type="button"
            onClick={() => handleFitToView()}
            className="px-2 py-1 rounded-lg text-purple-700 bg-purple-50 hover:bg-purple-100 ml-1 text-xs font-bold flex items-center gap-1 cursor-pointer"
            title="Enquadrar todo o fluxo na tela"
          >
            <span className="material-symbols-outlined text-sm">fit_screen</span>
            Ver Tudo
          </button>
        </div>
      </div>

      {/* ÁREA PRINCIPAL: CANVAS VISUAL ESTILO MANYCHAT + SIMULADOR WHATSAPP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[720px] relative">
        {/* ========================================================================= */}
        {/* CANVAS VISUAL COM NÓS E LINHAS BEZIER (CLICA E ARRASTA)                  */}
        {/* ========================================================================= */}
        <div
          className={`bg-slate-900 rounded-3xl border border-slate-800 relative overflow-hidden shadow-inner select-none transition-all ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          } ${showSimulator ? 'lg:col-span-8' : 'lg:col-span-12'}`}
          style={{
            backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.08) 1.5px, transparent 1.5px)`,
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
          ref={canvasRef}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onWheel={handleCanvasWheel}
        >
          {/* Instrução visual flutuante */}
          <div className="absolute top-4 left-4 z-10 bg-slate-800/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 text-[11px] text-slate-300 flex items-center gap-2 pointer-events-none shadow-sm">
            <span className="material-symbols-outlined text-purple-400 text-sm">pan_tool</span>
            <span>Arraste os blocos ou o fundo para mover. Clique no lápis (✎) para editar.</span>
          </div>

          {/* Controles Flutuantes de Zoom dentro da caixa de fluxos */}
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-4 z-20 bg-slate-800/90 backdrop-blur-md px-2 py-1.5 rounded-2xl border border-white/15 shadow-lg flex items-center gap-1 text-white"
          >
            <button
              type="button"
              onClick={() => handleZoomBy(-0.1)}
              className="w-7 h-7 rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
              title="Diminuir zoom"
            >
              <span className="material-symbols-outlined text-base">remove</span>
            </button>
            <span className="text-[11px] font-bold w-11 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleZoomBy(0.1)}
              className="w-7 h-7 rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
              title="Aumentar zoom"
            >
              <span className="material-symbols-outlined text-base">add</span>
            </button>
            <div className="w-px h-4 bg-white/15 mx-1" />
            <button
              type="button"
              onClick={() => handleFitToView()}
              className="px-2.5 h-7 rounded-xl bg-purple-600/80 hover:bg-purple-500 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="Enquadrar todo o fluxo"
            >
              <span className="material-symbols-outlined text-sm">fit_screen</span>
              <span>Ver tudo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 20, y: 20 });
              }}
              className="px-2 h-7 rounded-xl hover:bg-white/10 text-[11px] font-semibold text-slate-300 transition-colors cursor-pointer"
              title="Voltar para 100%"
            >
              100%
            </button>
          </div>

          {/* Container com Transformação de Zoom e Pan */}
          <div
            data-canvas-bg="true"
            className="w-full h-full absolute inset-0 transform-gpu"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* SVG DE CONEXÕES BEZIER ENTRE OS BLOCOS */}
            <svg
              className="absolute inset-0 w-[4000px] h-[3000px] pointer-events-none z-0"
              style={{ overflow: 'visible' }}
            >
              <defs>
                <marker
                  id="flow-arrow"
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#a855f7" />
                </marker>
              </defs>

              {connectionLines.map((line) => {
                const dx = Math.abs(line.endX - line.startX);
                const controlX1 = line.startX + Math.max(50, dx * 0.45);
                const controlX2 = line.endX - Math.max(50, dx * 0.45);
                const pathData = `M ${line.startX} ${line.startY} C ${controlX1} ${line.startY}, ${controlX2} ${line.endY}, ${line.endX} ${line.endY}`;

                return (
                  <g key={line.id}>
                    {/* Linha externa para brilho */}
                    <path
                      d={pathData}
                      fill="none"
                      stroke="#a855f7"
                      strokeWidth="3.5"
                      strokeOpacity="0.8"
                      strokeDasharray="6 3"
                      markerEnd="url(#flow-arrow)"
                    />
                  </g>
                );
              })}
            </svg>

            {/* RENDERIZAÇÃO DOS NÓS DO FLUXO (CARDS CLICA E ARRASTA) */}
            {flowConfig.nodes.map((node) => {
              const badge = getNodeBadge(node.type);
              const isSelected = selectedNodeId === node.id;

              return (
                <div
                  key={node.id}
                  onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
                  style={{
                    transform: `translate(${node.x}px, ${node.y}px)`,
                    width: '280px',
                  }}
                  className={`absolute z-10 rounded-2xl bg-white shadow-xl border-2 transition-shadow cursor-grab active:cursor-grabbing flex flex-col ${
                    isSelected
                      ? 'border-purple-500 ring-4 ring-purple-500/20 shadow-purple-500/10'
                      : 'border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  {/* Cabeçalho do Bloco */}
                  <div className="p-3 bg-slate-50 rounded-t-2xl border-b border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2 overflow-hidden">
                      <span className={`p-1 rounded-lg border text-xs flex items-center justify-center ${badge.bg}`}>
                        <span className="material-symbols-outlined text-[15px]">{badge.icon}</span>
                      </span>
                      <span className="text-xs font-bold text-slate-800 truncate" title={node.title}>
                        {node.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
                        }}
                        className={`p-1 rounded-md transition-colors cursor-pointer ${
                          isSelected
                            ? 'text-purple-700 bg-purple-100'
                            : 'text-slate-400 hover:text-purple-700 hover:bg-purple-50'
                        }`}
                        title="Editar Bloco"
                      >
                        <span className="material-symbols-outlined text-sm">edit</span>
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteNode(node.id);
                        }}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Excluir Bloco"
                      >
                        <span className="material-symbols-outlined text-sm">close</span>
                      </button>
                    </div>
                  </div>

                  {/* Corpo do Bloco com Conteúdo */}
                  <div className="p-3.5 space-y-2 text-xs">
                    {node.type === 'trigger' && (
                      <div className="space-y-1.5">
                        <span className="text-[10px] uppercase font-bold text-emerald-700 block">
                          Gatilhos que ativam o bot:
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {node.triggerKeywords?.map((kw, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono font-bold"
                            >
                              "{kw}"
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="text-slate-600 text-xs leading-relaxed line-clamp-3 bg-slate-50/70 p-2 rounded-xl border border-slate-100 font-sans whitespace-pre-line">
                      {node.content}
                    </p>

                    {/* Botões Interativos (Quando for Menu) */}
                    {node.buttons && node.buttons.length > 0 && (
                      <div className="pt-2 space-y-1.5 border-t border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Botões de Decisão do Cliente:
                        </span>
                        {node.buttons.map((btn) => {
                          const target = flowConfig.nodes.find((n) => n.id === btn.targetNodeId);
                          return (
                            <div
                              key={btn.id}
                              className="p-2 rounded-xl bg-purple-50/70 border border-purple-200/80 text-[11px] font-bold text-purple-900 flex items-center justify-between"
                            >
                              <span className="truncate max-w-[170px]">{btn.label}</span>
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-200/60 text-purple-800 uppercase font-mono">
                                {target ? '➔ ' + target.title.slice(0, 10) : 'Sem link'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Destino Sequencial quando não tiver botões */}
                    {node.nextNodeId && (!node.buttons || node.buttons.length === 0) && (
                      <div className="pt-1.5 flex items-center justify-between text-[10px] text-slate-500 font-medium">
                        <span>Próximo bloco:</span>
                        <span className="font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                          {flowConfig.nodes.find((n) => n.id === node.nextNodeId)?.title || 'Fim do Fluxo'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* PAINEL LATERAL DE EDIÇÃO DO NÓ SELECIONADO (DRAWER DENTRO DO CANVAS) */}
          {selectedNode && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="absolute top-4 right-4 bottom-4 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 z-20 flex flex-col overflow-hidden animate-in slide-in-from-right-4 duration-150"
            >
              <div className="p-3.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-purple-600 text-lg">edit_note</span>
                  <h3 className="font-bold text-xs text-slate-800">Editar Bloco do Fluxo</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>

              <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
                {/* Título do Bloco */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Nome / Título do Bloco
                  </label>
                  <input
                    type="text"
                    value={selectedNode.title}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFlowConfig((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, title: v } : n)),
                      }));
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                  />
                </div>

                {/* Mensagem de Texto */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-700">Texto da Mensagem</label>
                  </div>
                  <textarea
                    rows={4}
                    value={selectedNode.content}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFlowConfig((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, content: v } : n)),
                      }));
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                  />

                  {/* Variáveis Dinâmicas */}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <span className="text-[10px] text-slate-400 w-full">Inserir variável:</span>
                    {[
                      { code: '{empresa}', label: 'Empresa' },
                      { code: '{link_agendamento}', label: 'Link Agendamento' },
                      { code: '{endereco}', label: 'Endereço' },
                      { code: '{horario_atendimento}', label: 'Horários' },
                    ].map((v) => (
                      <button
                        key={v.code}
                        type="button"
                        onClick={() => {
                          setFlowConfig((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, content: `${n.content} ${v.code}` } : n
                            ),
                          }));
                        }}
                        className="px-1.5 py-0.5 rounded bg-purple-50 hover:bg-purple-100 text-purple-700 text-[10px] font-mono border border-purple-200"
                      >
                        +{v.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Se for Gatilho (Trigger Keywords) */}
                {selectedNode.type === 'trigger' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Palavras-Chave de Ativação (separadas por vírgula)
                    </label>
                    <input
                      type="text"
                      value={selectedNode.triggerKeywords?.join(', ') || ''}
                      onChange={(e) => {
                        const arr = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                        setFlowConfig((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, triggerKeywords: arr } : n
                          ),
                        }));
                      }}
                      placeholder="oi, ola, agendar, cardapio"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                    />
                  </div>
                )}

                {/* Se for Menu: Edição dos Botões e Conexões */}
                {selectedNode.type === 'menu' && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700">Botões de Opção</label>
                      <button
                        type="button"
                        onClick={() => {
                          const newBtn: ChatbotButton = {
                            id: `btn-${Date.now()}`,
                            label: 'Nova Opção',
                            targetNodeId: '',
                          };
                          setFlowConfig((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id
                                ? { ...n, buttons: [...(n.buttons || []), newBtn] }
                                : n
                            ),
                          }));
                        }}
                        className="text-[10px] font-bold text-purple-700 hover:text-purple-900"
                      >
                        + Adicionar Botão
                      </button>
                    </div>

                    {selectedNode.buttons?.map((btn, idx) => (
                      <div key={btn.id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <input
                            type="text"
                            value={btn.label}
                            onChange={(e) => {
                              const v = e.target.value;
                              setFlowConfig((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? {
                                        ...n,
                                        buttons: n.buttons?.map((b) => (b.id === btn.id ? { ...b, label: v } : b)),
                                      }
                                    : n
                                ),
                              }));
                            }}
                            className="w-full h-7 px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setFlowConfig((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? {
                                        ...n,
                                        buttons: n.buttons?.filter((b) => b.id !== btn.id),
                                      }
                                    : n
                                ),
                              }));
                            }}
                            className="text-slate-400 hover:text-rose-600 p-1"
                          >
                            <span className="material-symbols-outlined text-sm">delete</span>
                          </button>
                        </div>

                        {/* Seletor de Bloco de Destino */}
                        <div>
                          <label className="text-[10px] text-slate-500 font-medium block">Leva para o bloco:</label>
                          <select
                            value={btn.targetNodeId}
                            onChange={(e) => {
                              const v = e.target.value;
                              setFlowConfig((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? {
                                        ...n,
                                        buttons: n.buttons?.map((b) => (b.id === btn.id ? { ...b, targetNodeId: v } : b)),
                                      }
                                    : n
                                ),
                              }));
                            }}
                            className="w-full h-7 px-2 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-purple-800"
                          >
                            <option value="">-- Escolha um bloco de destino --</option>
                            {flowConfig.nodes
                              .filter((n) => n.id !== selectedNode.id)
                              .map((n) => (
                                <option key={n.id} value={n.id}>
                                  {n.title}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Se não for Menu: Próximo Bloco Sequencial */}
                {selectedNode.type !== 'menu' && (
                  <div className="pt-2 border-t border-slate-100">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Conectar com Próximo Bloco (Sequencial)
                    </label>
                    <select
                      value={selectedNode.nextNodeId || ''}
                      onChange={(e) => {
                        const v = e.target.value || undefined;
                        setFlowConfig((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, nextNodeId: v } : n)),
                        }));
                      }}
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-purple-900 focus:outline-none"
                    >
                      <option value="">-- Nenhum (Fim desta etapa) --</option>
                      {flowConfig.nodes
                        .filter((n) => n.id !== selectedNode.id)
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.title}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* SIMULADOR DE CELULAR WHATSAPP (TESTE DO FLUXO EM TEMPO REAL)              */}
        {/* ========================================================================= */}
        {showSimulator && (
          <div className="lg:col-span-4 bg-white rounded-3xl border border-[#eaedff] shadow-sm flex flex-col overflow-hidden h-[720px] animate-in fade-in duration-200">
            {/* Topo do Celular (Header do WhatsApp) */}
            <div className="bg-[#075e54] text-white p-3.5 flex items-center justify-between shrink-0 shadow-sm">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-emerald-700 flex items-center justify-center font-bold text-white text-xs border border-white/20">
                  {activeTenant.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h4 className="text-xs font-bold leading-tight truncate max-w-[150px]">
                    {activeTenant.name}
                  </h4>
                  <span className="text-[10px] text-emerald-200 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    online • Bot Ativo
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetSimulator}
                  className="p-1 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-800/60"
                  title="Reiniciar conversa de teste"
                >
                  <span className="material-symbols-outlined text-sm">refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSimulator(false)}
                  className="p-1 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-800/60"
                  title="Fechar Simulador"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            </div>

            {/* Fundo de Conversa do WhatsApp */}
            <div
              ref={chatScrollRef}
              className="flex-1 p-3.5 overflow-y-auto space-y-3 bg-[#efeae2]"
              style={{
                backgroundImage: `radial-gradient(circle, rgba(0,0,0,0.03) 1px, transparent 1px)`,
                backgroundSize: '16px 16px',
              }}
            >
              <div className="text-center my-1">
                <span className="px-2.5 py-1 rounded-md bg-[#ffffff]/80 text-[#54656f] text-[10px] font-semibold shadow-2xs">
                  Hoje • Simulação do Fluxo
                </span>
              </div>

              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'} animate-in fade-in duration-150`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl p-3 shadow-xs text-xs whitespace-pre-line leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-[#d9fdd3] text-[#111b21] rounded-tr-none'
                        : 'bg-white text-[#111b21] rounded-tl-none'
                    }`}
                  >
                    <p>{msg.text}</p>
                    <span className="text-[9px] text-[#667781] block text-right mt-1">
                      {msg.time}
                    </span>
                  </div>

                  {/* Botões Interativos no WhatsApp */}
                  {msg.buttons && msg.buttons.length > 0 && (
                    <div className="mt-1.5 flex flex-col gap-1 w-[85%]">
                      {msg.buttons.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => handleSimulatorButtonClick(b)}
                          className="w-full py-2 px-3 rounded-xl bg-white hover:bg-[#f0f2f5] text-[#00a884] text-xs font-bold shadow-xs border border-slate-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-sm">reply</span>
                          {b.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {isBotTyping && (
                <div className="flex items-center gap-1.5 p-2.5 rounded-2xl bg-white shadow-xs w-fit text-xs text-slate-500 rounded-tl-none animate-pulse">
                  <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                  <span>Digitando...</span>
                </div>
              )}
            </div>

            {/* Input de Mensagem do Simulador */}
            <form onSubmit={handleSimulatorSubmit} className="p-2.5 bg-[#f0f2f5] border-t border-slate-200 flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Digite como se fosse o cliente..."
                className="flex-1 h-10 px-3.5 rounded-full bg-white border border-slate-200 text-xs text-[#111b21] focus:outline-none"
              />
              <button
                type="submit"
                className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">send</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Modal de Conexão com o WhatsApp Real (Z-API Webhook) */}
      {isWebhookModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-6 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white">
                  <span className="material-symbols-outlined text-2xl">sync_alt</span>
                </div>
                <div>
                  <h3 className="text-lg font-bold">Conectar Chatbot ao WhatsApp Real</h3>
                  <p className="text-xs text-emerald-100">
                    {(activeTenant.settings as any)?.zapiInstanceId && (activeTenant.settings as any)?.zapiToken
                      ? 'Instância Z-API configurada. Ative o Webhook abaixo para o Chatbot responder automaticamente.'
                      : 'Configure sua instância Z-API primeiro em WhatsApp Pro → Avançado (ou solicite ao administrador).'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsWebhookModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-slate-800 text-xs">
              {/* Alerta honesto quando Z-API ainda não foi configurada para esta empresa */}
              {!((activeTenant.settings as any)?.zapiInstanceId && (activeTenant.settings as any)?.zapiToken) && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-amber-900">
                  <span className="material-symbols-outlined text-amber-600 text-lg shrink-0">warning</span>
                  <div className="space-y-1">
                    <p className="font-bold">Instância Z-API ainda não configurada para esta empresa</p>
                    <p className="text-[11px] leading-relaxed">
                      Para ativar o Chatbot no WhatsApp, a empresa precisa ter o <strong>Instance ID</strong> e o <strong>Token</strong> configurados em <strong>WhatsApp Pro → Avançado</strong> (ou provisionados pelo administrador no Super Admin).
                    </p>
                  </div>
                </div>
              )}

              {/* URL do Webhook da Empresa */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-emerald-600 text-sm">link</span>
                    URL do Webhook do seu Chatbot:
                  </span>
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                      (activeTenant.settings as any)?.zapiInstanceId && (activeTenant.settings as any)?.zapiToken
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-amber-100 text-amber-800 border-amber-300'
                    }`}
                  >
                    {(activeTenant.settings as any)?.zapiInstanceId && (activeTenant.settings as any)?.zapiToken
                      ? 'Pronto para Ativar'
                      : 'Aguardando Z-API'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={getZapiWebhookEdgeFunctionUrl(
                      activeTenant.slug || activeTenant.id,
                      activeTenant.webhookToken,
                      customHost.trim() || undefined
                    )}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-xs font-mono text-slate-700 select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url = getZapiWebhookEdgeFunctionUrl(
                        activeTenant.slug || activeTenant.id,
                        activeTenant.webhookToken,
                        customHost.trim() || undefined
                      );
                      navigator.clipboard.writeText(url);
                      onTriggerToast('URL do Webhook copiada para a área de transferência!');
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <span className="material-symbols-outlined text-sm">content_copy</span>
                    Copiar
                  </button>
                </div>

                <p className="text-[11px] text-slate-500">
                  Esta é a Supabase Edge Function de produção que recebe as mensagens do cliente via HTTPS, processa o fluxo do Chatbot e responde via Z-API.
                </p>
              </div>

              {/* Botão de Sincronização Automática com a Z-API */}
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-emerald-700 text-base">bolt</span>
                    Sincronização com 1 Clique
                  </div>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Configura automaticamente esta URL no painel da sua Z-API via API.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSyncWebhookWithZapi}
                  disabled={
                    isSyncingWebhook ||
                    !((activeTenant.settings as any)?.zapiInstanceId && (activeTenant.settings as any)?.zapiToken)
                  }
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-sm">
                    {isSyncingWebhook ? 'sync' : 'cloud_upload'}
                  </span>
                  {isSyncingWebhook ? 'Sincronizando...' : 'Ativar na Z-API Agora'}
                </button>
              </div>

              {/* Dica para Testes em Localhost (exibida apenas em ambiente local) */}
              {typeof window !== 'undefined' &&
                (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                    <div className="font-bold text-amber-900 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-amber-600 text-sm">info</span>
                      Testando no Computador Local (Localhost)?
                    </div>
                    <p className="text-[11px] text-amber-800 leading-relaxed">
                      A Z-API está na nuvem e requer uma URL pública com HTTPS para entregar as mensagens.
                      Se estiver rodando em <code>localhost:3000</code>, abra uma nova janela de terminal e execute:
                    </p>
                    <div className="p-2.5 rounded-xl bg-amber-900/10 border border-amber-300 font-mono text-[11px] text-amber-950 font-semibold select-all">
                      npx localtunnel --port 3000
                    </div>
                    <input
                      type="text"
                      placeholder="Ex: https://meu-tunel.loca.lt"
                      value={customHost}
                      onChange={(e) => setCustomHost(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs text-amber-950 placeholder:text-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                )}

              {/* Passo a Passo */}
              <div className="space-y-2">
                <div className="font-bold text-slate-800">Passo a passo manual (se preferir colar no painel da Z-API):</div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-600 leading-relaxed">
                  <li>Acesse o painel da <a href="https://developer.z-api.io" target="_blank" rel="noreferrer" className="text-emerald-700 underline font-bold">Z-API</a> e selecione sua instância.</li>
                  <li>No menu lateral, clique em <strong>Webhooks</strong>.</li>
                  <li>No campo <strong>"Ao receber mensagem"</strong> (on-message-received), cole a URL acima e salve.</li>
                  <li>Pronto! Mande um <em>"Olá"</em> do seu WhatsApp para o número conectado e o bot responderá com o fluxo ManyChat!</li>
                </ol>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsWebhookModalOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO ESTILIZADA (SUBSTITUI window.confirm NATIVO) */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmDialog.tone === 'amber'
                    ? 'bg-amber-100 text-amber-700'
                    : confirmDialog.tone === 'rose'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-purple-100 text-[#7c3aed]'
                }`}
              >
                <span className="material-symbols-outlined text-xl">
                  {confirmDialog.tone === 'amber'
                    ? 'warning'
                    : confirmDialog.tone === 'rose'
                    ? 'delete'
                    : 'restart_alt'}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-extrabold text-[#131b2e]">
                  {confirmDialog.title}
                </h3>
                <p className="text-xs text-[#4a4455] mt-1 leading-relaxed">
                  {confirmDialog.description}
                </p>
                {confirmDialog.details && confirmDialog.details.length > 0 && (
                  <ul className="mt-2.5 space-y-1 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 list-disc list-inside">
                    {confirmDialog.details.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#f8f9ff] border-t border-[#eaedff] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-xl border border-[#cbd5e1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#4a4455] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  await action();
                }}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 ${
                  confirmDialog.tone === 'amber'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : confirmDialog.tone === 'rose'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#7c3aed] hover:bg-[#630ed4]'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
