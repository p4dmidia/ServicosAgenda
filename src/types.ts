export type ScreenType = 
  | 'visao-geral'
  | 'agenda'
  | 'clientes'
  | 'profissionais'
  | 'servicos'
  | 'whatsapp'
  | 'agente-ia'
  | 'financeiro'
  | 'pagamentos'
  | 'marketing'
  | 'fidelidade'
  | 'clube-de-assinatura'
  | 'afiliados'
  | 'estoque'
  | 'relatorios'
  | 'configuracoes'
  | 'ajuda-e-suporte'
  | 'super-admin'
  | 'agendamento-online'
  | 'formularios';

export type TeamMemberRole =
  | 'owner'
  | 'gerente'
  | 'recepcionista'
  | 'profissional'
  | 'financeiro'
  | 'personalizado';

export interface TeamPermissions {
  allowedScreens?: ScreenType[];
  onlyOwnAgenda?: boolean;
  canEditAppointments?: boolean;
  canDeleteAppointments?: boolean;
  canViewFinancialValues?: boolean;
  canManageTeam?: boolean;
}

export interface TeamMemberRecord {
  id: string;
  tenantId: string;
  tenantName?: string;
  tenantSlug?: string;
  userId: string;
  name: string;
  email: string;
  phone?: string;
  role: TeamMemberRole | string;
  permissions: TeamPermissions;
  professionalId?: string | null;
  professionalName?: string | null;
  isActive: boolean;
  isSuperAdmin?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type AppointmentStatus = 
  | 'CONFIRMADO' 
  | 'AGENDADO' 
  | 'AGUARDANDO CONFIRMAÇÃO' 
  | 'EM ATENDIMENTO' 
  | 'CONCLUIDO' 
  | 'CANCELADO'
  | 'NAO_COMPARECEU';

export type PricingMode = 'fixed' | 'consultation';
export type BookingModality = 'presencial' | 'online';

export interface TenantSettings {
  allowSignalBooking: boolean;
  signalAmount: number;
  defaultPricingMode?: PricingMode;
  defaultConsultationModalities?: BookingModality[];
  defaultMeetingUrl?: string;
  depositType?: 'percentage' | 'fixed' | 'none';
  depositPercentage?: number;
  depositFixedAmount?: number;
  depositGateway?: 'pix_manual' | 'mercadopago' | 'asaas' | 'efi' | 'stripe';
  depositMercadoPagoAccessToken?: string;
  depositMercadoPagoPublicKey?: string;
  depositAsaasApiKey?: string;
  depositAsaasEnvironment?: 'production' | 'sandbox';
  depositEfiClientId?: string;
  depositEfiClientSecret?: string;
  depositEfiPixKey?: string;
  depositStripePublishableKey?: string;
  depositStripeSecretKey?: string;
  depositPixKey?: string;
  depositPixKeyType?: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';
  depositPixMerchantName?: string;
  depositPixMerchantCity?: string;
  depositInstructions?: string;
  primaryColor: string;
  secondaryColor?: string;
  reminderHoursBefore: number[];
  segment: 'clinica' | 'barbearia' | 'salao' | 'estetica';
  coverImage?: string;
  instagram?: string;
  whatsapp?: string;
  description?: string;
  businessHours?: {
    open: string;
    close: string;
  };
  intervalMinutes?: number;
  minAdvanceHours?: number;
  workDays?: string[];
  notifications?: {
    reminder24h?: boolean;
    reminder2h?: boolean;
    npsReview?: boolean;
    reactivationAlert?: boolean;
  };
  pixKey?: string;
  professionalSchedules?: Record<string, {
    useCustomSchedule?: boolean;
    workDays?: string[];
    open?: string;
    close?: string;
    lunchStart?: string;
    lunchEnd?: string;
    intervalMinutes?: number;
    minAdvanceHours?: number;
  }>;
  professionalPixSettings?: Record<string, {
    useCustomPix?: boolean;
    pixKey?: string;
    pixKeyType?: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';
    merchantName?: string;
    allowSignalBooking?: boolean;
    depositPercentage?: number;
  }>;
  loyaltyConfig?: FidelidadeConfig;
  loyaltyAdjustments?: Record<string, { cashbackDelta: number; pointsDelta: number; redeemedDelta: number; earnedDelta: number }>;
  campaigns?: any[];
  coupons?: any[];
  subscriptionPlans?: SubscriptionPlan[];
  clientSubscriptions?: ClientSubscription[];
  afiliadosConfig?: {
    defaultCommissionPercent: number;
    payoutDay: number;
    cookieDays: number;
  };
  afiliadosList?: AfiliadoItem[];
  afiliadosLeads?: AfiliadoLead[];
  agenteIaConfig?: AgenteIaConfig;
  chatbotFlow?: ChatbotFlowConfig;
  customForms?: CustomForm[];
  formSubmissions?: FormSubmission[];
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  type: 'clinica' | 'barbearia' | 'salao' | 'estetica';
  status: 'ativo' | 'suspenso' | 'pendente';
  plan: 'Bronze' | 'Prata' | 'Ouro' | 'Pro' | 'Enterprise';
  subscriptionStatus?: 'trial' | 'active' | 'past_due' | 'canceled' | 'suspended';
  trialEndsAt?: string;
  subscriptionExpiresAt?: string;
  currentPlan?: 'starter' | 'pro' | 'enterprise';
  monthlyFee: number;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  address: string;
  logo?: string;
  webhookToken?: string;
  createdAt: string;
  activeProfessionalsCount: number;
  activeAppointmentsCount: number;
  settings: TenantSettings;
}


export interface Appointment {
  id: string;
  tenantId?: string;
  clientId?: string;
  serviceId?: string;
  professionalId?: string;
  time: string;
  clientName: string;
  clientPhone: string;
  clientPhoto?: string;
  clientInitials?: string;
  service: string;
  professional: string;
  status: AppointmentStatus;
  price?: number;
  duration?: string;
  date?: string;
  notes?: string;
  bookingModality?: BookingModality;
  meetingUrl?: string;
  isConsultation?: boolean;
}

export interface Professional {
  id: string;
  tenantId?: string;
  name: string;
  role: string;
  initials: string;
  activeAppointments: number;
  capacityPercent: number;
  colorClass: string;
  photo?: string;
  phone?: string;
  email?: string;
  registrationNumber?: string;
  specialties?: string[];
  address?: string;
  instagram?: string;
  bio?: string;
}

export interface Client {
  id: string;
  tenantId?: string;
  name: string;
  phone: string;
  email: string;
  photo?: string;
  initials: string;
  lastVisit: string;
  totalSpent: number;
  status: 'Ativo' | 'Sem retorno (+30d)' | 'Sem retorno (+60d)' | 'Novo';
  favoriteService: string;
}

export interface ServiceItem {
  id: string;
  tenantId?: string;
  name: string;
  category: string;
  duration: string;
  price: number;
  description: string;
  pricingMode?: PricingMode;
  consultationModalities?: BookingModality[];
  consultationFee?: number;
  onlineMeetingUrl?: string;
}

export type Service = ServiceItem;

export interface AttentionItem {
  id: string;
  title: string;
  badge: string;
  badgeType: 'amber' | 'rose' | 'orange' | 'purple' | 'neutral';
  icon: string;
  actionText?: string;
}

// ETAPA 5: FIDELIDADE & CASHBACK
export interface FidelidadeConfig {
  active: boolean;
  cashbackPercent: number; // ex: 5%
  pointsPerReal: number;   // ex: 1 pt por R$ 1
  pointValueInReais: number; // ex: 100 pts = R$ 5 (0.05)
  expiryMonths: number;
}

export interface FidelidadeClientSummary {
  clientId: string;
  clientName: string;
  clientPhone: string;
  pointsBalance: number;
  cashbackBalance: number;
  totalEarnedCashback: number;
  totalRedeemedCashback: number;
  lastMovementDate: string;
}

export interface FidelidadeTransaction {
  id: string;
  clientId: string;
  clientName: string;
  type: 'CREDITO' | 'RESGATE' | 'EXPIRADO';
  points: number;
  cashbackAmount: number;
  description: string;
  date: string;
}

// ETAPA 5: CLUBE DE ASSINATURA RECORRENTE
export interface SubscriptionPlan {
  id: string;
  name: string;
  category: string;
  price: number;
  interval: 'mensal' | 'trimestral' | 'semestral' | 'anual';
  description: string;
  includedServices: string[];
  maxSessionsPerMonth: number; // 999 para ilimitado
  activeSubscribersCount: number;
  isPopular?: boolean;
}

export interface ClientSubscription {
  id: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  planId: string;
  planName: string;
  price: number;
  status: 'Ativo' | 'Inadimplente' | 'Cancelado' | 'Pendente';
  paymentMethod: 'Cartão de Crédito Recorrente' | 'PIX Recorrente';
  startDate: string;
  nextBillingDate: string;
  sessionsUsed: number;
  sessionsTotal: number;
}

// ETAPA 5: CONTROLE DE ESTOQUE
export interface ProductItem {
  id: string;
  sku: string;
  name: string;
  category: 'Tratamentos' | 'Home Care' | 'Insumos Clínicos' | 'Pomadas & Ceras' | 'Acessórios';
  costPrice: number;
  salePrice: number;
  stockQuantity: number;
  minStockAlert: number;
  unit: 'un' | 'ml' | 'g' | 'kit';
  supplier?: string;
  lastRestocked: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'ENTRADA' | 'SAIDA_VENDA' | 'SAIDA_USO_INTERNO' | 'AJUSTE_BALANCO';
  quantity: number;
  unitCost: number;
  reason: string;
  date: string;
  operator: string;
}

// ETAPA 6: PROGRAMA DE AFILIADOS / PARCEIROS SAAS
export interface AfiliadoItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  referralCode: string;
  referralLink: string;
  commissionPercent: number; // ex: 20% recorrente
  totalLeads: number;
  totalConversions: number;
  totalCommissionEarned: number;
  totalCommissionPaid: number;
  pendingBalance: number;
  status: 'Ativo' | 'Pendente' | 'Bloqueado';
  pixKey: string;
  joinedAt: string;
}

export interface AfiliadoLead {
  id: string;
  afiliadoId: string;
  afiliadoName: string;
  clinicName: string;
  ownerName: string;
  planName: string;
  monthlyValue: number;
  commissionValue: number;
  status: 'Em Teste' | 'Assinante Ativo' | 'Cancelado';
  signupDate: string;
}

// ETAPA 6: AGENTE DE INTELIGÊNCIA ARTIFICIAL CONVERSACIONAL
export interface AgenteIaConfig {
  enabled: boolean;
  agentName: string;
  toneOfVoice: 'clinico_especialista' | 'amigavel' | 'formal' | 'descontraido';
  autoConfirmAppointments: boolean;
  allowCancelAndReschedule: boolean;
  emergencyEscalationPhone: string;
  clinicDescription: string;
  specialInstructions: string;
  simulatedConversationsCount: number;
}

// ETAPA: CHATBOT DE ATENDIMENTO VISUAL (ESTILO MANYCHAT - CLICA E ARRASTA)
export type ChatbotNodeType = 
  | 'trigger'          // Gatilho inicial
  | 'message'          // Mensagem de texto com variáveis
  | 'menu'             // Menu com botões interativos
  | 'appointment_link' // Envio do link de agendamento online
  | 'human_handoff'    // Transferência para atendente humano
  | 'question'         // Pergunta com resposta do cliente
  | 'delay';           // Espera / Digitando...

export interface ChatbotButton {
  id: string;
  label: string;
  targetNodeId: string;
}

export interface ChatbotNode {
  id: string;
  type: ChatbotNodeType;
  title: string;
  x: number;
  y: number;
  content: string;
  triggerKeywords?: string[];
  buttons?: ChatbotButton[];
  nextNodeId?: string;
  variableName?: string;
  delaySeconds?: number;
}

export interface ChatbotFlowConfig {
  enabled: boolean;
  botName: string;
  nodes: ChatbotNode[];
  simulatedConversationsCount: number;
  fallbackMessage: string;
  humanHandoffPhone: string;
}

// ==============================================================================
// ETAPA: FORMULÁRIOS DINÂMICOS, ANAMNESE & PRONTUÁRIO TÉCNICO
// ==============================================================================
export type FormFieldType = 
  | 'text' 
  | 'textarea' 
  | 'number' 
  | 'date' 
  | 'boolean' 
  | 'boolean_with_text' 
  | 'select' 
  | 'checkbox_group' 
  | 'terms_agreement'
  | 'signature';

export interface FormField {
  id: string;
  label: string;
  type: FormFieldType;
  placeholder?: string;
  required?: boolean;
  options?: string[]; // Para select e checkbox_group
  subLabel?: string;
  helpText?: string;
  conditionFieldId?: string;
  conditionValue?: any;
}

export interface FormSection {
  id: string;
  title: string;
  description?: string;
  fields: FormField[];
}

export interface CustomForm {
  id: string;
  tenantId?: string;
  title: string;
  description: string;
  category: 'toxina_botulinica' | 'depilacao_laser' | 'anamnese_geral' | 'termo_consentimento' | 'personalizado';
  linkedServiceIds: string[]; // IDs dos serviços do catálogo vinculados
  isRequired: boolean;
  sections: FormSection[];
  hasProductDataSection?: boolean; // Para diluição, lote, validade (injetáveis como Botox)
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductApplicationData {
  productBrand?: string;
  lotNumber?: string;
  expirationDate?: string;
  dilutionDate?: string;
  dilutionVolume?: string;
  diluentUsed?: string;
  unitsApplied?: number;
  applicationDate?: string;
  professionalNotes?: string;
}

export interface FormSubmission {
  id: string;
  tenantId: string;
  formId: string;
  formTitle: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  clientCpf?: string;
  appointmentId?: string;
  serviceId?: string;
  serviceName?: string;
  professionalName?: string;
  answers: Record<string, any>;
  productData?: ProductApplicationData;
  signature?: string;
  signatureAccepted?: boolean;
  status?: 'completo' | 'parcial';
  signedAt?: string;
  createdAt: string;
}




