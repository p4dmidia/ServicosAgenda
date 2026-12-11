import { ScreenType, Tenant } from '../types';

export type OnboardingPhaseId = 'essencial' | 'operacao' | 'crescimento';

export interface OnboardingLiveContext {
  tenant: Tenant | null;
  servicesCount: number;
  professionalsCount: number;
  clientsCount: number;
  appointmentsCount: number;
}

export interface OnboardingStepCompletion {
  done: boolean;
  label: string;
}

export interface OnboardingGuideStep {
  id: string;
  order: number;
  screen: ScreenType;
  phase: OnboardingPhaseId;
  phaseLabel: string;
  title: string;
  shortTitle: string;
  icon: string;
  summary: string;
  whyOrderMatters: string;
  whatToFill: string[];
  proTip: string;
  actionButtonLabel: string;
  keywords: string[];
  checkCompletion?: (ctx: OnboardingLiveContext) => OnboardingStepCompletion;
}

export const ONBOARDING_PHASES: Array<{
  id: OnboardingPhaseId;
  title: string;
  subtitle: string;
  badgeColor: string;
}> = [
  {
    id: 'essencial',
    title: 'Fase 1 · Primeiros Passos Essenciais',
    subtitle: 'Configure nesta ordem para liberar o agendamento online em poucos minutos.',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  {
    id: 'operacao',
    title: 'Fase 2 · Clientes, Pagamentos & WhatsApp',
    subtitle: 'Receba via Pix, organize seu caixa e automatize mensagens e atendimento.',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    id: 'crescimento',
    title: 'Fase 3 · Clínico, Fidelização & Gestão Avançada',
    subtitle: 'Recursos extras para aumentar o retorno dos clientes e controlar toda a operação.',
    badgeColor: 'bg-sky-100 text-sky-800 border-sky-200',
  },
];

export const ONBOARDING_GUIDE_STEPS: OnboardingGuideStep[] = [
  // ============================================================================
  // FASE 1 — PRIMEIROS PASSOS ESSENCIAIS (1 a 6)
  // ============================================================================
  {
    id: 'step-visao-geral',
    order: 1,
    screen: 'visao-geral',
    phase: 'essencial',
    phaseLabel: 'Fase 1 · Essenciais',
    title: 'Visão Geral (Painel de Comando)',
    shortTitle: 'Visão Geral',
    icon: 'grid_view',
    summary:
      'Aqui você acompanha o resumo do dia da sua empresa: agendamentos de hoje, faturamento real do período, taxa de ocupação da equipe e atalhos rápidos.',
    whyOrderMatters:
      'Comece conhecendo este painel — conforme você preencher as próximas etapas (serviços, profissionais e agenda), todos os números aqui passam a atualizar automaticamente.',
    whatToFill: [
      'Esta tela é de acompanhamento e não exige cadastro manual.',
      'Use os botões de Atalhos Rápidos no rodapé para criar um agendamento ou cadastrar um cliente em segundos.',
      'Use a barra de busca no topo (ou Ctrl+K) para encontrar qualquer cliente ou serviço rapidamente.',
    ],
    proTip:
      'Você pode pausar este tour a qualquer momento clicando em "Pausar para preencher" e retomar exatamente de onde parou pelo botão Ajuda no canto inferior direito.',
    actionButtonLabel: 'Explorar Visão Geral',
    keywords: ['dashboard', 'inicio', 'resumo', 'visao geral', 'atalhos', 'ocupacao', 'faturamento'],
  },
  {
    id: 'step-configuracoes',
    order: 2,
    screen: 'configuracoes',
    phase: 'essencial',
    phaseLabel: 'Fase 1 · Essenciais',
    title: 'Configurações da Empresa',
    shortTitle: 'Configurações',
    icon: 'settings',
    summary:
      'Define a identidade da sua empresa: nome, endereço, telefone/WhatsApp, logo, cor da marca, dias da semana e horário de funcionamento.',
    whyOrderMatters:
      'É o 1º cadastro recomendado porque o endereço, os horários de atendimento e a identidade visual aparecem automaticamente no link de agendamento online e nas mensagens enviadas aos clientes.',
    whatToFill: [
      'Aba Dados da Empresa: confira o nome do estabelecimento, endereço completo, WhatsApp, logo e cor da marca.',
      'Aba Regras da Agenda: marque os dias e horários de atendimento e escolha o Modelo de Venda da unidade: "Preço Visível" (ex.: barbearia/salão) ou "Venda Consultiva / Sob Consulta" (avaliação presencial ou online via Google Meet para passar orçamento).',
      'Se usar Venda Consultiva, marque as modalidades aceitas (Presencial e/ou Online via Google Meet) e opcionalmente informe seu link padrão do Google Meet.',
      'Clique em Salvar Alterações antes de continuar.',
    ],
    proTip:
      'Empresas com serviços mistos podem deixar o padrão da unidade como "Preço Visível" e ativar "Sob Consulta / Avaliação" apenas em procedimentos específicos na tela de Serviços.',
    actionButtonLabel: 'Preencher Configurações',
    keywords: [
      'configuracoes',
      'empresa',
      'logo',
      'horario',
      'endereco',
      'cor',
      'funcionamento',
      'dias',
      'venda consultiva',
      'sob consulta',
      'avaliacao',
      'orcamento',
      'ocultar preco',
      'meet',
      'online',
      'presencial',
    ],
    checkCompletion: ({ tenant }) => {
      const hasAddress = Boolean(tenant?.address && tenant.address.trim().length > 3 && tenant.address !== 'Endereço Principal');
      const hasPhone = Boolean(tenant?.ownerPhone || tenant?.settings?.whatsapp);
      const done = hasAddress && hasPhone;
      return {
        done,
        label: done ? 'Dados básicos configurados' : 'Complete endereço e WhatsApp',
      };
    },
  },
  {
    id: 'step-servicos',
    order: 3,
    screen: 'servicos',
    phase: 'essencial',
    phaseLabel: 'Fase 1 · Essenciais',
    title: 'Serviços & Preços',
    shortTitle: 'Serviços',
    icon: 'spa',
    summary:
      'É o catálogo oficial de tudo o que sua empresa oferece, com nome do procedimento, categoria, preço e tempo de duração.',
    whyOrderMatters:
      'Cadastre os serviços antes de criar agendamentos: a duração de cada serviço controla o bloqueio automático de horários na agenda e no link público.',
    whatToFill: [
      'Clique em "+ Novo Serviço" e informe o Nome do procedimento (ex.: Limpeza de Pele, Corte + Barba, Harmonização Facial).',
      'Escolha o Modo de Exibição no Agendamento Online: "Preço Visível (R$)" para agendamento direto ou "Sob Consulta / Avaliação" para ocultar o valor e o cliente agendar uma consulta de orçamento.',
      'No modo Sob Consulta, escolha se a avaliação pode ser Presencial, Online (Google Meet) ou ambos, defina a taxa de avaliação (R$ 0 para gratuita) e o link da sala Meet (opcional).',
      'Defina a Duração em minutos e a Categoria, depois salve e repita para os principais serviços.',
    ],
    proTip:
      'Ideal para clínicas de estética ou negócios híbridos: você pode mostrar o preço em serviços simples e usar "Sob Consulta / Avaliação" nos procedimentos de maior valor que exigem orçamento personalizado.',
    actionButtonLabel: 'Cadastrar Serviços',
    keywords: [
      'servicos',
      'procedimentos',
      'precos',
      'catalogo',
      'duracao',
      'valor',
      'categoria',
      'sob consulta',
      'avaliacao',
      'orcamento',
      'ocultar preco',
      'venda consultiva',
      'meet',
      'online',
      'presencial',
    ],
    checkCompletion: ({ servicesCount }) => ({
      done: servicesCount > 0,
      label: servicesCount > 0 ? `${servicesCount} serviço(s) cadastrado(s)` : 'Nenhum serviço cadastrado',
    }),
  },
  {
    id: 'step-profissionais',
    order: 4,
    screen: 'profissionais',
    phase: 'essencial',
    phaseLabel: 'Fase 1 · Essenciais',
    title: 'Profissionais & Escalas',
    shortTitle: 'Profissionais',
    icon: 'badge',
    summary:
      'Gerencia todos os especialistas que atendem na sua empresa, bem como a escala individual (dias, horário de entrada, almoço e saída) de cada um.',
    whyOrderMatters:
      'Com os profissionais cadastrados e suas escalas salvas, cada especialista ganha uma coluna própria na Agenda e aparece como opção no Agendamento Online.',
    whatToFill: [
      'Clique em "+ Novo profissional" e informe Nome, Especialidade/Cargo e contato.',
      'Depois de salvar, clique em "Ver escala" no cartão do profissional.',
      'Marque os dias em que ele trabalha, horário de abertura/fechamento, intervalo de almoço e clique em Salvar Escala.',
    ],
    proTip:
      'Mesmo se você trabalhar sozinho(a), cadastre a si mesmo como profissional para que a agenda e a taxa de ocupação funcionem corretamente.',
    actionButtonLabel: 'Cadastrar Profissionais',
    keywords: ['profissionais', 'equipe', 'especialistas', 'escala', 'almoco', 'jornada', 'ocupacao'],
    checkCompletion: ({ professionalsCount }) => ({
      done: professionalsCount > 0,
      label:
        professionalsCount > 0
          ? `${professionalsCount} profissional(is) ativo(s)`
          : 'Nenhum profissional cadastrado',
    }),
  },
  {
    id: 'step-agendamento-online',
    order: 5,
    screen: 'agendamento-online',
    phase: 'essencial',
    phaseLabel: 'Fase 1 · Essenciais',
    title: 'Agendamento Online (Link Público)',
    shortTitle: 'Agendamento Online',
    icon: 'public',
    summary:
      'Gera o link exclusivo da sua empresa e o QR Code para os clientes escolherem serviço, profissional, data e horário sozinhos 24h por dia.',
    whyOrderMatters:
      'Agora que você já configurou a empresa, os serviços e os profissionais, já pode testar o link público e colocar na bio do Instagram e no WhatsApp.',
    whatToFill: [
      'Copie o Link Público de Agendamento exibido na tela e coloque na bio do Instagram e no WhatsApp.',
      'Use a aba "Prévia do Cliente" para testar exatamente como seu cliente vê os serviços, preços (ou o modo "Sob Consulta / Avaliação" com escolha entre Presencial e Online via Google Meet) e horários disponíveis.',
      'Se quiser cobrar sinal antecipado via Pix na reserva, ative essa opção aqui ou em Gateway & Pix (em avaliações gratuitas o Pix de sinal é pulado automaticamente).',
      'Baixe ou imprima o QR Code para deixar na recepção.',
    ],
    proTip:
      'Horários já ocupados na Agenda são bloqueados automaticamente no link público — e nos serviços em Venda Consultiva, o cliente escolhe se prefere avaliação Presencial ou Online (Meet) direto no agendamento.',
    actionButtonLabel: 'Ver Link & Prévia',
    keywords: [
      'link',
      'agendamento online',
      'qr code',
      'instagram',
      'bio',
      'publico',
      'reservar',
      'avaliacao',
      'sob consulta',
      'orcamento',
      'meet',
      'online',
      'presencial',
    ],
    checkCompletion: ({ servicesCount, professionalsCount }) => {
      const done = servicesCount > 0 && professionalsCount > 0;
      return {
        done,
        label: done ? 'Link pronto para receber clientes' : 'Cadastre 1 serviço e 1 profissional',
      };
    },
  },
  {
    id: 'step-agenda',
    order: 6,
    screen: 'agenda',
    phase: 'essencial',
    phaseLabel: 'Fase 1 · Essenciais',
    title: 'Agenda de Atendimentos',
    shortTitle: 'Agenda',
    icon: 'calendar_today',
    summary:
      'Sua grade diária e semanal de horários. Todos os agendamentos feitos pela recepção ou pelo link online aparecem aqui em tempo real.',
    whyOrderMatters:
      'É a tela que você mais vai usar no dia a dia para confirmar presença, concluir atendimentos, remarcar ou bloquear horários de folga/almoço.',
    whatToFill: [
      'Clique em "+ Novo Agendamento" para registrar um atendimento manual na grade.',
      'Clique nos botões do cartão para marcar como "Concluir", "Cancelar" ou "Não compareceu".',
      'Agendamentos de Venda Consultiva aparecem identificados com o selo "Avaliação • Presencial" ou "Avaliação • Online (Meet)" — nas consultas online, use os botões "Abrir Meet" e "Enviar link Meet" pelo WhatsApp em 1 clique.',
      'Use o botão "Bloquear Horário" quando um profissional precisar ausentar-se em algum período.',
    ],
    proTip:
      'Sempre marque o atendimento como "Concluído" ao finalizar — isso alimenta seus relatórios reais, o histórico do cliente e o financeiro.',
    actionButtonLabel: 'Abrir Agenda',
    keywords: [
      'agenda',
      'horarios',
      'calendario',
      'bloquear',
      'agendar',
      'status',
      'no-show',
      'faltou',
      'avaliacao',
      'meet',
      'online',
      'presencial',
      'venda consultiva',
    ],
    checkCompletion: ({ appointmentsCount }) => ({
      done: appointmentsCount > 0,
      label:
        appointmentsCount > 0
          ? `${appointmentsCount} agendamento(s) registrado(s)`
          : 'Faça seu primeiro agendamento',
    }),
  },

  // ============================================================================
  // FASE 2 — CLIENTES, PAGAMENTOS & WHATSAPP (7 a 11)
  // ============================================================================
  {
    id: 'step-clientes',
    order: 7,
    screen: 'clientes',
    phase: 'operacao',
    phaseLabel: 'Fase 2 · Operação',
    title: 'Carteira de Clientes',
    shortTitle: 'Clientes',
    icon: 'groups',
    summary:
      'Base completa dos seus clientes com telefone, e-mail, histórico de atendimentos e contato rápido pelo WhatsApp.',
    whyOrderMatters:
      'Clientes que agendam pelo link público entram aqui automaticamente, mas você também pode cadastrar sua carteira atual para usar em campanhas e fidelidade.',
    whatToFill: [
      'Clique em "+ Novo Cliente" para adicionar manualmente clientes que você já atende.',
      'Preencha Nome completo e WhatsApp com DDD (essencial para lembretes e marketing).',
      'Use a busca para consultar rapidamente histórico e observações de qualquer cliente.',
    ],
    proTip:
      'Sempre cadastre o WhatsApp com DDD (ex.: 11 99999-9999) para os envios e atalhos funcionarem sem erro.',
    actionButtonLabel: 'Ver Clientes',
    keywords: ['clientes', 'pacientes', 'cadastro', 'telefone', 'carteira', 'historico'],
    checkCompletion: ({ clientsCount }) => ({
      done: clientsCount > 0,
      label: clientsCount > 0 ? `${clientsCount} cliente(s) na base` : 'Nenhum cliente cadastrado',
    }),
  },
  {
    id: 'step-pagamentos',
    order: 8,
    screen: 'pagamentos',
    phase: 'operacao',
    phaseLabel: 'Fase 2 · Operação',
    title: 'Gateway & Pix (Sinal e Cobranças)',
    shortTitle: 'Gateway & Pix',
    icon: 'payments',
    summary:
      'Configura sua Chave Pix (ou gateway como Mercado Pago / Asaas), define se o cliente paga sinal na reserva e permite gerar QR Code Pix no balcão.',
    whyOrderMatters:
      'Configurar sua Chave Pix antes de cobrar sinal evita erros ao gerar QR Codes e permite dar baixa manual lançando automaticamente a receita no Financeiro.',
    whatToFill: [
      'Aba Configurar Gateway: informe sua Chave Pix (CPF, CNPJ, E-mail, Telefone ou Aleatória), Nome do Recebedor e Cidade, e clique em Salvar.',
      'Aba Regras de Sinal: se quiser reduzir faltas, ative a cobrança de sinal e escolha percentual (ex.: 30%) ou valor fixo.',
      'Aba Transações: gere cobranças Pix avulsas no balcão e clique em "Ver Pix → Confirmar Recebimento" quando o cliente pagar.',
    ],
    proTip:
      'Ao confirmar um recebimento aqui, o sistema já atualiza o status para Aprovado e lança a entrada automaticamente no Financeiro.',
    actionButtonLabel: 'Configurar Pix',
    keywords: ['pix', 'pagamentos', 'gateway', 'sinal', 'reserva', 'qr code', 'mercado pago', 'asaas', 'cobranca'],
    checkCompletion: ({ tenant }) => {
      const hasPix = Boolean(tenant?.settings?.depositPixKey || tenant?.settings?.pixKey);
      return {
        done: hasPix,
        label: hasPix ? 'Chave Pix configurada' : 'Chave Pix ainda não configurada',
      };
    },
  },
  {
    id: 'step-financeiro',
    order: 9,
    screen: 'financeiro',
    phase: 'operacao',
    phaseLabel: 'Fase 2 · Operação',
    title: 'Controle Financeiro & Fluxo de Caixa',
    shortTitle: 'Financeiro',
    icon: 'account_balance',
    summary:
      'Consolida todas as receitas (atendimentos e recebimentos) e despesas da empresa (aluguel, produtos, luz, comissões), mostrando o saldo líquido real.',
    whyOrderMatters:
      'Centraliza toda a saúde financeira do negócio em um só lugar, evitando planilhas paralelas.',
    whatToFill: [
      'Clique em "+ Nova Receita" ou "+ Nova Despesa" para registrar entradas avulsas e contas a pagar.',
      'Informe descrição, categoria, valor e forma de pagamento (Pix, Cartão, Dinheiro).',
      'Acompanhe o saldo e filtre movimentações por tipo e período.',
    ],
    proTip:
      'Registre suas despesas fixas logo no início do mês para ver o lucro real da clínica/barbearia em tempo real.',
    actionButtonLabel: 'Abrir Financeiro',
    keywords: ['financeiro', 'caixa', 'receita', 'despesa', 'lucro', 'comissao', 'faturamento'],
  },
  {
    id: 'step-whatsapp',
    order: 10,
    screen: 'whatsapp',
    phase: 'operacao',
    phaseLabel: 'Fase 2 · Operação',
    title: 'WhatsApp Pro & Automações',
    shortTitle: 'WhatsApp Pro',
    icon: 'chat',
    summary:
      'Conecta o WhatsApp comercial da sua empresa via QR Code e gerencia a régua de mensagens automáticas (confirmação, lembrete 24h, pós-atendimento e transmissões).',
    whyOrderMatters:
      'Configure o WhatsApp aqui antes de ativar o Chatbot, pois ambos utilizam a conexão da sua instância Z-API.',
    whatToFill: [
      'Se você usa conta própria Z-API, clique em "Avançado" e salve Instance ID, Token e Client-Token (se o administrador já provisionou para você, pule direto para o QR Code).',
      'Clique em "Conectar WhatsApp via QR Code" e escaneie com o celular da empresa.',
      'Na aba "Régua de Gatilhos", ative/pause cada disparo, personalize o texto e clique em "Salvar Modelo".',
      'Use a aba "Histórico" para conferir todos os envios registrados no banco.',
    ],
    proTip:
      'Sempre clique em "Salvar Modelo" após editar o texto de um gatilho para gravar a mudança no banco de dados.',
    actionButtonLabel: 'Configurar WhatsApp',
    keywords: ['whatsapp', 'z-api', 'qr code', 'lembrete', 'confirmacao', 'transmissao', 'automacao', 'disparo'],
    checkCompletion: ({ tenant }) => {
      const s = (tenant?.settings || {}) as Record<string, any>;
      const configured = Boolean(s.zapiInstanceId && s.zapiToken);
      return {
        done: configured,
        label: configured ? 'Instância Z-API configurada' : 'Z-API ainda não conectada',
      };
    },
  },
  {
    id: 'step-chatbot',
    order: 11,
    screen: 'agente-ia',
    phase: 'operacao',
    phaseLabel: 'Fase 2 · Operação',
    title: 'Chatbot WhatsApp (Fluxo Automático)',
    shortTitle: 'Chatbot WhatsApp',
    icon: 'alt_route',
    summary:
      'Construtor visual de atendimento automático no WhatsApp: responde saudações, mostra menu de opções, envia seu link de agendamento e transfere para humano.',
    whyOrderMatters:
      'Funciona integrado ao WhatsApp Pro para atender clientes 24h mesmo quando você estiver em atendimento.',
    whatToFill: [
      'Clique em qualquer bloco do mapa visual para editar a mensagem, palavras-chave de gatilho ou botões do menu.',
      'Use o Simulador interativo ao lado para testar a conversa antes de colocar no ar.',
      'Clique em "Salvar Fluxo" para gravar as alterações no banco de dados.',
      'Com a Z-API configurada, clique em "Conectar ao WhatsApp" e depois em "Ativar na Z-API Agora".',
    ],
    proTip:
      'Deixe uma opção "Falar com Atendente" no menu principal — quando o cliente escolher, o robô pausa para sua equipe assumir.',
    actionButtonLabel: 'Abrir Chatbot',
    keywords: ['chatbot', 'bot', 'robo', 'fluxo', 'webhook', 'atendimento automatico', 'menu'],
  },

  // ============================================================================
  // FASE 3 — CLÍNICO, FIDELIZAÇÃO & GESTÃO AVANÇADA (12 a 18)
  // ============================================================================
  {
    id: 'step-formularios',
    order: 12,
    screen: 'formularios',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Formulários, Anamnese & Prontuário',
    shortTitle: 'Formulários',
    icon: 'assignment',
    summary:
      'Crie fichas de anamnese, termos de consentimento e avaliações clínicas vinculadas a procedimentos específicos, com histórico no Prontuário do paciente.',
    whyOrderMatters:
      'Ideal para clínicas de estética e saúde: os formulários criados aqui podem ser vinculados aos serviços já cadastrados na Fase 1.',
    whatToFill: [
      'Clique em "Restaurar Modelos" para carregar fichas prontas (Toxina Botulínica e Depilação a Laser) ou em "+ Novo Formulário" para criar do zero.',
      'Vincule o formulário aos serviços desejados no construtor e clique em Salvar.',
      'Acompanhe todas as fichas respondidas na aba "Prontuário de Pacientes".',
    ],
    proTip:
      'Respostas com alergias, gestação ou uso de medicação recebem destaque visual de alerta clínico no prontuário.',
    actionButtonLabel: 'Abrir Formulários',
    keywords: ['formularios', 'anamnese', 'prontuario', 'ficha', 'termo', 'estetica', 'saude', 'botox', 'laser'],
  },
  {
    id: 'step-marketing',
    order: 13,
    screen: 'marketing',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Marketing, Campanhas & Cupons',
    shortTitle: 'Marketing',
    icon: 'campaign',
    summary:
      'Recupere clientes inativos (+30 dias), crie cupons promocionais reais (que aparecem no Portal do Cliente) e envie campanhas segmentadas no WhatsApp.',
    whyOrderMatters:
      'Usa automaticamente sua base real de clientes e agendamentos para separar inativos, VIPs e aniversariantes.',
    whatToFill: [
      'Aba Cupons: clique em "Novo Cupom" para criar códigos de desconto (% ou R$) com limite de uso.',
      'Aba Segmentação: veja quantos clientes estão inativos ou são VIPs na sua base real.',
      'Clique em "Criar Campanha" para salvar e disparar uma mensagem personalizada para o segmento escolhido.',
    ],
    proTip:
      'Cupons ativos criados aqui ficam automaticamente visíveis na aba "Clube & VIP" do Portal do Cliente.',
    actionButtonLabel: 'Abrir Marketing',
    keywords: ['marketing', 'campanhas', 'cupons', 'desconto', 'inativos', 'vip', 'reengajamento'],
  },
  {
    id: 'step-fidelidade',
    order: 14,
    screen: 'fidelidade',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Fidelidade & Cashback',
    shortTitle: 'Fidelidade',
    icon: 'loyalty',
    summary:
      'Programa de pontos e cashback para incentivar o retorno recorrente dos clientes, com saldo sincronizado no Portal do Cliente.',
    whyOrderMatters:
      'Ajuda a transformar clientes ocasionais em recorrentes com recompensas claras.',
    whatToFill: [
      'Defina quantos pontos o cliente ganha por real gasto e o percentual de cashback.',
      'Salve as regras do programa no topo da tela.',
      'Use o botão de creditar/resgatar pontos para movimentar o saldo real de um cliente cadastrado.',
    ],
    proTip:
      'O saldo de pontos e cashback creditado aqui aparece imediatamente no cartão VIP do cliente quando ele entra no portal.',
    actionButtonLabel: 'Abrir Fidelidade',
    keywords: ['fidelidade', 'pontos', 'cashback', 'recompensa', 'vip', 'resgate'],
  },
  {
    id: 'step-clube',
    order: 15,
    screen: 'clube-de-assinatura',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Clube de Assinaturas (Recorrência)',
    shortTitle: 'Clube Assinatura',
    icon: 'card_membership',
    summary:
      'Crie planos mensais recorrentes (ex.: Corte Ilimitado, Clube da Pele) e controle as sessões usadas por cada cliente assinante.',
    whyOrderMatters:
      'Gera receita previsível todo mês (MRR) e fideliza clientes de alta frequência.',
    whatToFill: [
      'Clique em "Criar Novo Plano", defina nome, valor mensal, serviços incluídos e limite de sessões por mês.',
      'Clique em "Novo Assinante" para vincular um cliente a um plano ativo.',
      'A cada visita do assinante, registre o uso da sessão diretamente na tabela de assinantes.',
    ],
    proTip:
      'O cliente também acompanha o plano ativo e quantas sessões já utilizou no mês dentro do Portal do Cliente.',
    actionButtonLabel: 'Abrir Clube',
    keywords: ['clube', 'assinatura', 'mensalidade', 'recorrencia', 'planos', 'sessoes', 'mrr'],
  },
  {
    id: 'step-estoque',
    order: 16,
    screen: 'estoque',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Estoque & Insumos',
    shortTitle: 'Estoque',
    icon: 'inventory_2',
    summary:
      'Controla produtos de revenda e insumos clínicos com custo, preço de venda, saldo atual, histórico de entradas/saídas e alerta de estoque baixo.',
    whyOrderMatters:
      'Evita faltar material no meio do atendimento e mostra o valor parado em estoque.',
    whatToFill: [
      'Clique em "+ Novo Produto" e informe nome, categoria, custo, venda, quantidade inicial e estoque mínimo.',
      'Use os botões rápidos (+1 / -1) ou "Registrar Movimentação" sempre que comprar ou consumir um insumo.',
      'Acompanhe na aba "Movimentações" quem retirou ou repôs cada item.',
    ],
    proTip:
      'Configure um "Estoque Mínimo" realista para receber destaque visual antes do insumo acabar.',
    actionButtonLabel: 'Abrir Estoque',
    keywords: ['estoque', 'insumos', 'produtos', 'entrada', 'saida', 'inventario', 'minimo'],
  },
  {
    id: 'step-afiliados',
    order: 17,
    screen: 'afiliados',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Parceiros & Afiliados',
    shortTitle: 'Afiliados',
    icon: 'share',
    summary:
      'Cadastre parceiros e influenciadores que indicam novos clientes para sua empresa, com código de indicação, chave Pix e controle de comissões.',
    whyOrderMatters:
      'Permite criar um canal de indicação estruturado com registro real de cada indicação e pagamento.',
    whatToFill: [
      'Clique em "+ Novo Afiliado", informe nome, e-mail, percentual de comissão e chave Pix.',
      'Copie e entregue o link/código exclusivo de indicação para o parceiro.',
      'Registre leads indicados e acompanhe o saldo de comissões pagas e pendentes.',
    ],
    proTip:
      'Funciona muito bem para parcerias com academias, influenciadores locais e outros profissionais complementares.',
    actionButtonLabel: 'Abrir Afiliados',
    keywords: ['afiliados', 'parceiros', 'indicacao', 'comissao', 'leads', 'influenciadores'],
  },
  {
    id: 'step-relatorios',
    order: 18,
    screen: 'relatorios',
    phase: 'crescimento',
    phaseLabel: 'Fase 3 · Crescimento',
    title: 'Relatórios Gerenciais',
    shortTitle: 'Relatórios',
    icon: 'bar_chart',
    summary:
      'Consolida indicadores reais da operação: receita, ticket médio, taxa de conclusão/cancelamento, ranking de serviços e desempenho por profissional.',
    whyOrderMatters:
      'É o fechamento da gestão — com a rotina rodando nas telas anteriores, aqui você toma decisões com base em números 100% reais do seu banco.',
    whatToFill: [
      'Selecione o período desejado para analisar o desempenho da empresa.',
      'Compare quais serviços e profissionais trazem mais retorno.',
      'Exporte os dados sempre que precisar prestar contas ou planejar metas.',
    ],
    proTip:
      'Parabéns por chegar ao último passo do tour! Sempre que tiver dúvida em qualquer tela, use o botão Ajuda no canto inferior direito.',
    actionButtonLabel: 'Abrir Relatórios',
    keywords: ['relatorios', 'indicadores', 'metricas', 'ticket medio', 'ranking', 'desempenho', 'exportar'],
  },
];

export function getGuideStepById(stepId?: string | null): OnboardingGuideStep | undefined {
  if (!stepId) return undefined;
  return ONBOARDING_GUIDE_STEPS.find((s) => s.id === stepId);
}

export function getGuideStepByScreen(screen: ScreenType): OnboardingGuideStep | undefined {
  return ONBOARDING_GUIDE_STEPS.find((s) => s.screen === screen);
}
