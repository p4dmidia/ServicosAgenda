import { ChatbotFlowConfig, ChatbotNode, ChatbotButton } from '../types';

// ==============================================================================
// SESSÃO DE CONVERSA EM MEMÓRIA (POR NÚMERO DE TELEFONE)
// ==============================================================================
export interface ChatSession {
  phone: string;
  currentNodeId: string;
  updatedAt: number;
  isHumanHandoff?: boolean;
}

const sessionsMap = new Map<string, ChatSession>();
const SESSION_TTL_MS = 45 * 60 * 1000; // 45 minutos de inatividade

export function getOrCreateSession(phone: string): ChatSession {
  const cleanPhone = phone.replace(/\D/g, '');
  const now = Date.now();
  const existing = sessionsMap.get(cleanPhone);

  if (existing && now - existing.updatedAt < SESSION_TTL_MS) {
    existing.updatedAt = now;
    return existing;
  }

  const newSession: ChatSession = {
    phone: cleanPhone,
    currentNodeId: 'node-trigger',
    updatedAt: now,
    isHumanHandoff: false,
  };
  sessionsMap.set(cleanPhone, newSession);
  return newSession;
}

export function resetSession(phone: string) {
  const cleanPhone = phone.replace(/\D/g, '');
  sessionsMap.delete(cleanPhone);
}

// ==============================================================================
// MODELO GENÉRICO DE ATENDIMENTO PADRÃO (DEFAULT FLOW)
// ==============================================================================
export const createDefaultFlow = (
  tenantName: string,
  slug: string,
  hostOrigin: string = 'https://servicosagenda.com.br'
): ChatbotFlowConfig => {
  const bookingLink = `${hostOrigin}/agendar/${slug || 'empresa'}`;

  return {
    enabled: true,
    botName: 'Assistente Virtual',
    simulatedConversationsCount: 184,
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
        triggerKeywords: ['oi', 'ola', 'olá', 'bom dia', 'boa tarde', 'boa noite', 'agendar', 'horario', 'horário', 'menu', 'início', 'inicio'],
        nextNodeId: 'node-welcome',
      },
      {
        id: 'node-welcome',
        type: 'message',
        title: 'Mensagem de Boas-Vindas',
        x: 420,
        y: 180,
        content: `Olá! Seja muito bem-vindo(a) à *${tenantName || 'nossa empresa'}*! ✨\nÉ um prazer ter você por aqui. Sou o assistente virtual e estou pronto para te atender com agilidade.`,
        nextNodeId: 'node-menu',
      },
      {
        id: 'node-menu',
        type: 'menu',
        title: 'Menu Principal de Opções',
        x: 800,
        y: 120,
        content: 'Como posso te ajudar hoje? Digite o *número* da opção desejada:',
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
        content: `Excelente escolha! 🌟\nVocê pode escolher o serviço, o profissional de preferência e o melhor horário em tempo real pelo nosso link seguro:\n\n👉 {link_agendamento}\n\nLeva menos de 1 minuto e sua vaga fica confirmada instantaneamente na nossa agenda!`,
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
        content: `Trabalhamos com profissionais qualificados e os melhores produtos do mercado.\n\nVocê pode conferir a lista completa de procedimentos, tempo de duração e valores atualizados diretamente pelo link:\n👉 {link_agendamento}\n\nDeseja garantir sua vaga agora?`,
        buttons: [
          { id: 'btn-serv-1', label: '📅 1. Quero agendar agora', targetNodeId: 'node-booking' },
          { id: 'btn-serv-2', label: '👤 2. Falar com atendente', targetNodeId: 'node-human' },
          { id: 'btn-serv-3', label: '🔙 3. Voltar ao Menu', targetNodeId: 'node-menu' },
        ],
      },
      {
        id: 'node-location',
        type: 'message',
        title: 'Localização & Horário',
        x: 1240,
        y: 520,
        content: `📍 *Endereço:*\n{endereco}\n\n⏰ *Horário de Funcionamento:*\n{horario_atendimento}\n\nAtendimento com hora marcada para seu conforto e pontualidade. Esperamos sua visita!`,
        buttons: [
          { id: 'btn-loc-1', label: '📅 1. Agendar Meu Horário', targetNodeId: 'node-booking' },
          { id: 'btn-loc-2', label: '🔙 2. Voltar ao Menu Principal', targetNodeId: 'node-menu' },
        ],
      },
      {
        id: 'node-human',
        type: 'human_handoff',
        title: 'Transferência para Atendente',
        x: 1240,
        y: 740,
        content: 'Entendido! Já notifiquei nossa equipe. 📲\nEm alguns instantes um de nossos atendentes continuará a conversa por aqui com você. Por favor, aguarde só um momento! 🙏',
      },
    ],
  };
};

// ==============================================================================
// NORMALIZAÇÃO DE TEXTO PARA COMPARAÇÃO INTELIGENTE
// ==============================================================================
export function normalizeText(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// ==============================================================================
// FORMATAÇÃO DE RESPOSTA PARA WHATSAPP
// ==============================================================================
export function formatNodeForWhatsApp(
  node: ChatbotNode,
  tenantInfo: {
    name?: string;
    slug?: string;
    address?: string;
    businessHours?: string;
    hostOrigin?: string;
  }
): string {
  const host = tenantInfo.hostOrigin || 'https://servicosagenda.com.br';
  const bookingLink = `${host}/agendar/${tenantInfo.slug || 'empresa'}`;
  const address = tenantInfo.address || 'Consulte nosso endereço';
  const hours = tenantInfo.businessHours || 'Segunda a Sábado das 08h às 19h';

  let content = node.content || '';
  content = content.replace(/\{empresa\}/gi, tenantInfo.name || 'nossa empresa');
  content = content.replace(/\{link_agendamento\}/gi, bookingLink);
  content = content.replace(/\{endereco\}/gi, address);
  content = content.replace(/\{horario_atendimento\}/gi, hours);
  content = content.replace(/\{horario\}/gi, hours);

  // Se o nó possui botões / opções, anexa a lista numerada legível para o WhatsApp
  if (node.buttons && node.buttons.length > 0) {
    const optionsText = node.buttons
      .map((btn, index) => {
        // Se o botão já tiver número no label (ex: "📅 1. Agendar"), mantém limpo
        const cleanLabel = btn.label.replace(/^\d+[\.\-\)]\s*/, '').trim();
        return `${index + 1}️⃣ ${cleanLabel}`;
      })
      .join('\n');

    content = `${content}\n\n${optionsText}\n\n👉 _Responda com o *número* da opção desejada._`;
  }

  return content.trim();
}

// ==============================================================================
// MOTOR DE EXECUÇÃO DO CHATBOT (WHATSAPP INBOUND)
// ==============================================================================
export interface ProcessMessageParams {
  phone: string;
  incomingText: string;
  flowConfig: ChatbotFlowConfig;
  tenantInfo: {
    id: string;
    name: string;
    slug: string;
    address?: string;
    businessHours?: string;
    hostOrigin?: string;
  };
}

export interface ProcessMessageResult {
  replyText: string;
  currentNodeId: string;
  shouldReply: boolean;
  isHumanHandoff?: boolean;
}

export function processChatbotMessage(params: ProcessMessageParams): ProcessMessageResult {
  const { phone, incomingText, flowConfig, tenantInfo } = params;

  if (!flowConfig.enabled) {
    return {
      replyText: '',
      currentNodeId: '',
      shouldReply: false,
    };
  }

  const session = getOrCreateSession(phone);
  const normalizedInput = normalizeText(incomingText);
  const nodes = flowConfig.nodes || [];

  // Palavras de reinício global (volta para o menu ou boas-vindas)
  const isGlobalRestart = [
    'oi', 'ola', 'ola!', 'oi!', 'bom dia', 'boa tarde', 'boa noite', 
    'menu', 'inicio', 'início', 'reset', 'voltar', 'começar', 'comecar', 'ajuda'
  ].includes(normalizedInput);

  // Se já estava em transferência humana
  if (session.isHumanHandoff) {
    if (isGlobalRestart) {
      // Cliente pediu para voltar ao menu ou mandou saudação, reativa o bot
      session.isHumanHandoff = false;
      session.currentNodeId = 'node-menu';
    } else {
      // Deixa a conversa aberta para atendente humano responder
      return {
        replyText: '',
        currentNodeId: session.currentNodeId,
        shouldReply: false,
        isHumanHandoff: true,
      };
    }
  }

  // 1. Busca correspondência em TODOS os blocos de Gatilho (Trigger Nodes) configurados no fluxo
  const triggerNodes = nodes.filter(n => n.type === 'trigger');
  let matchedTriggerNode: ChatbotNode | undefined;

  for (const trig of triggerNodes) {
    if (trig.triggerKeywords && trig.triggerKeywords.length > 0) {
      const isMatched = trig.triggerKeywords.some(kw => {
        const normKw = normalizeText(kw);
        if (!normKw) return false;
        return (
          normalizedInput === normKw ||
          normalizedInput.split(/\s+/).includes(normKw) ||
          normalizedInput.includes(normKw)
        );
      });
      if (isMatched) {
        matchedTriggerNode = trig;
        break;
      }
    }
  }

  // Se ativou um bloco de gatilho personalizado (ex: palavra "teste", "duvidas", etc.)
  if (matchedTriggerNode && matchedTriggerNode.nextNodeId) {
    const targetNode = nodes.find(n => n.id === matchedTriggerNode!.nextNodeId);
    if (targetNode) {
      session.isHumanHandoff = targetNode.type === 'human_handoff';
      session.currentNodeId = targetNode.id;

      let reply = formatNodeForWhatsApp(targetNode, tenantInfo);

      // Encadeamento automático de próximo nó (ex: mensagem intermediária -> menu)
      if (targetNode.nextNodeId && (!targetNode.buttons || targetNode.buttons.length === 0)) {
        const chainedNode = nodes.find(n => n.id === targetNode.nextNodeId);
        if (chainedNode) {
          reply = `${reply}\n\n${formatNodeForWhatsApp(chainedNode, tenantInfo)}`;
          session.currentNodeId = chainedNode.id;
          if (chainedNode.type === 'human_handoff') {
            session.isHumanHandoff = true;
          }
        }
      }

      return {
        replyText: reply,
        currentNodeId: session.currentNodeId,
        shouldReply: true,
        isHumanHandoff: session.isHumanHandoff,
      };
    }
  }

  // Se for início de conversa ou comando de reinício geral
  if (isGlobalRestart || !session.currentNodeId || session.currentNodeId === 'node-trigger') {
    const welcomeNode = nodes.find(n => n.id === 'node-welcome') || nodes.find(n => n.type === 'message');
    const menuNode = nodes.find(n => n.id === 'node-menu') || nodes.find(n => n.type === 'menu');

    // Se temos boas-vindas e menu, compõe uma primeira resposta completa e acolhedora
    if (welcomeNode && menuNode && welcomeNode.id !== menuNode.id) {
      const welcomeText = formatNodeForWhatsApp(welcomeNode, tenantInfo);
      const menuText = formatNodeForWhatsApp(menuNode, tenantInfo);
      session.currentNodeId = menuNode.id;

      return {
        replyText: `${welcomeText}\n\n${menuText}`,
        currentNodeId: menuNode.id,
        shouldReply: true,
      };
    }

    if (menuNode) {
      session.currentNodeId = menuNode.id;
      return {
        replyText: formatNodeForWhatsApp(menuNode, tenantInfo),
        currentNodeId: menuNode.id,
        shouldReply: true,
      };
    }
  }

  // Busca o nó atual em que a conversa se encontra
  const currentNode = nodes.find(n => n.id === session.currentNodeId) || nodes.find(n => n.type === 'menu');

  if (!currentNode) {
    const fallbackNode = nodes.find(n => n.type === 'menu') || nodes[0];
    session.currentNodeId = fallbackNode?.id || 'node-menu';
    return {
      replyText: formatNodeForWhatsApp(fallbackNode, tenantInfo),
      currentNodeId: session.currentNodeId,
      shouldReply: true,
    };
  }

  // Se o nó atual é um Menu com botões, avalia a escolha do usuário
  if (currentNode.buttons && currentNode.buttons.length > 0) {
    let matchedButton: ChatbotButton | undefined;

    // 1. Tenta correspondência por número digitado (ex: "1", "2", "3")
    const optionNumber = parseInt(normalizedInput, 10);
    if (!isNaN(optionNumber) && optionNumber >= 1 && optionNumber <= currentNode.buttons.length) {
      matchedButton = currentNode.buttons[optionNumber - 1];
    }

    // 2. Tenta correspondência por texto do botão ou palavras-chave comuns
    if (!matchedButton) {
      matchedButton = currentNode.buttons.find(btn => {
        const normBtn = normalizeText(btn.label);
        if (normBtn.includes(normalizedInput) || normalizedInput.includes(normBtn)) return true;
        
        // Atalhos inteligentes
        if (normalizedInput.includes('agendar') && (normBtn.includes('agendar') || normBtn.includes('horario'))) return true;
        if ((normalizedInput.includes('preco') || normalizedInput.includes('servico')) && normBtn.includes('procedimento')) return true;
        if ((normalizedInput.includes('onde') || normalizedInput.includes('endereco') || normalizedInput.includes('local')) && normBtn.includes('endereco')) return true;
        if ((normalizedInput.includes('atendente') || normalizedInput.includes('humano') || normalizedInput.includes('pessoa')) && normBtn.includes('atendente')) return true;
        return false;
      });
    }

    if (matchedButton && matchedButton.targetNodeId) {
      const targetNode = nodes.find(n => n.id === matchedButton!.targetNodeId);
      if (targetNode) {
        session.currentNodeId = targetNode.id;

        if (targetNode.type === 'human_handoff') {
          session.isHumanHandoff = true;
        }

        let reply = formatNodeForWhatsApp(targetNode, tenantInfo);

        // Se o nó de destino tem um próximo nó encadeado (ex: agendamento -> confirmação)
        if (targetNode.nextNodeId) {
          const chainedNode = nodes.find(n => n.id === targetNode.nextNodeId);
          if (chainedNode) {
            reply = `${reply}\n\n${formatNodeForWhatsApp(chainedNode, tenantInfo)}`;
            session.currentNodeId = chainedNode.id;
          }
        }

        return {
          replyText: reply,
          currentNodeId: session.currentNodeId,
          shouldReply: true,
          isHumanHandoff: targetNode.type === 'human_handoff',
        };
      }
    }
  }

  // Se o nó atual possui nextNodeId automático (ex: mensagem intermediária)
  if (currentNode.nextNodeId) {
    const nextNode = nodes.find(n => n.id === currentNode.nextNodeId);
    if (nextNode) {
      session.currentNodeId = nextNode.id;
      return {
        replyText: formatNodeForWhatsApp(nextNode, tenantInfo),
        currentNodeId: nextNode.id,
        shouldReply: true,
      };
    }
  }

  // Caso não tenha entendido a resposta, envia mensagem de fallback com o menu para orientar o cliente
  const menuNode = nodes.find(n => n.type === 'menu') || currentNode;
  session.currentNodeId = menuNode.id;

  const fallbackMsg = flowConfig.fallbackMessage || 
    'Não consegui entender essa resposta. 🤔\nPor favor, escolha uma das opções do menu:';

  return {
    replyText: `${fallbackMsg}\n\n${formatNodeForWhatsApp(menuNode, tenantInfo)}`,
    currentNodeId: menuNode.id,
    shouldReply: true,
  };
}
