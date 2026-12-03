import React, { useState, useEffect } from 'react';
import { useTenant } from '../../context/TenantContext';
import { generatePixCopiaECola, getPixQrCodeImageUrl } from '../../services/pixGeneratorService';
import {
  SaasInvoiceItem,
  fetchSaasInvoicesFromSupabase,
  createPendingSaasInvoiceInSupabase,
} from '../../services/saasBillingService';

interface SaaSPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTriggerToast: (msg: string) => void;
}

interface SaaSPlan {
  id: 'starter' | 'pro' | 'enterprise';
  name: string;
  priceMonthly: number;
  priceYearly: number;
  tag?: string;
  description: string;
  features: string[];
  maxProfessionals: string;
  maxAppointments: string;
}

const SAAS_PLANS: SaaSPlan[] = [
  {
    id: 'starter',
    name: 'Starter',
    priceMonthly: 49.90,
    priceYearly: 479.00,
    description: 'Ideal para profissionais autônomos e pequenos espaços.',
    maxProfessionals: 'Até 2 Profissionais',
    maxAppointments: '150 Agendamentos/mês',
    features: [
      'Agendamento Online 24/7',
      'Lembretes via WhatsApp',
      'Cobrança de Sinal PIX Direto',
      'Controle Financeiro Básico',
      'Suporte via Chat/WhatsApp',
    ],
  },
  {
    id: 'pro',
    name: 'Profissional Pro',
    priceMonthly: 89.90,
    priceYearly: 859.00,
    tag: 'MAIS POPULAR',
    description: 'Perfeito para barbearias, salões e clínicas em expansão.',
    maxProfessionals: 'Até 10 Profissionais',
    maxAppointments: 'Ilimitados',
    features: [
      'Tudo do Starter',
      'Automações Z-API Ilimitadas',
      'Chatbot de Fluxo no WhatsApp',
      'Clube de Assinaturas & Fidelidade',
      'Multi-Unidades / Relatórios Avançados',
      'Split de Comissões por Profissional',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise VIP',
    priceMonthly: 149.90,
    priceYearly: 1439.00,
    description: 'Para redes, franquias e operações de alta demanda.',
    maxProfessionals: 'Profissionais Ilimitados',
    maxAppointments: 'Ilimitados',
    features: [
      'Tudo do Pro',
      'Domínio Personalizado Próprio',
      'Prioridade no Atendimento 24/7',
      'Gerente de Contas Dedicado',
      'Treinamento de Equipe',
      'API Aberta & Integrações Customizadas',
    ],
  },
];

export const SaaSPlanModal: React.FC<SaaSPlanModalProps> = ({ isOpen, onClose, onTriggerToast }) => {
  const { activeTenant } = useTenant();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<SaaSPlan>(SAAS_PLANS[1]);
  const [isCheckoutStep, setIsCheckoutStep] = useState(false);
  const [isSubmittingInvoice, setIsSubmittingInvoice] = useState(false);
  const [invoices, setInvoices] = useState<SaasInvoiceItem[]>([]);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(false);

  useEffect(() => {
    if (!isOpen || !activeTenant?.id) return;
    let cancelled = false;
    setIsLoadingInvoices(true);
    fetchSaasInvoicesFromSupabase(activeTenant.id)
      .then((rows) => {
        if (!cancelled) setInvoices(rows);
      })
      .catch((err) => {
        console.warn('Erro ao carregar faturas SaaS:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingInvoices(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTenant?.id]);

  if (!isOpen || !activeTenant) return null;

  const currentPrice = billingCycle === 'yearly' ? selectedPlan.priceYearly : selectedPlan.priceMonthly;
  const externalRef = `SUB-${activeTenant.id.slice(0, 8).toUpperCase()}-${selectedPlan.id.toUpperCase()}`;

  // Gerador de Pix da Plataforma para assinatura do SaaS
  const pixCopiaECola = generatePixCopiaECola({
    pixKey: 'financeiro@servicosagenda.com',
    merchantName: 'SERVICOS AGENDA SAAS',
    merchantCity: 'SAO PAULO',
    amount: currentPrice,
    txId: `SUB${activeTenant.id.slice(0, 8).toUpperCase()}`,
    description: `Assinatura ${selectedPlan.name} ${activeTenant.name.slice(0, 15)}`,
  });

  const qrCodeUrl = getPixQrCodeImageUrl(pixCopiaECola);

  const handleCopyPix = () => {
    navigator.clipboard?.writeText(pixCopiaECola);
    onTriggerToast('Código Pix Copia e Cola copiado com sucesso!');
  };

  // Registra fatura REAL pendente em public.saas_invoices (ativação ocorre após confirmação/aprovação do pagamento)
  const handleCreatePendingInvoice = async () => {
    setIsSubmittingInvoice(true);
    try {
      const created = await createPendingSaasInvoiceInSupabase({
        tenantId: activeTenant.id,
        planId: selectedPlan.id,
        planName: selectedPlan.name,
        amount: currentPrice,
        billingCycle,
        externalReference: externalRef,
        pixCopyPaste: pixCopiaECola,
      });

      setInvoices((prev) => [created, ...prev]);
      onTriggerToast(
        `Fatura do plano ${selectedPlan.name} registrada como pendente! Assim que o pagamento for confirmado, o plano será ativado.`
      );
      setIsCheckoutStep(false);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao registrar fatura no banco de dados.');
    } finally {
      setIsSubmittingInvoice(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto flex flex-col gap-6">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-100">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-100 text-purple-800 text-xs font-bold mb-2">
              <span className="material-symbols-outlined text-sm">verified</span>
              Planos & Assinatura SaaS
            </div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              Escolha o Plano Ideal para a sua Empresa
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Desbloqueie todo o potencial do Serviços Agenda para <strong>{activeTenant.name}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {!isCheckoutStep ? (
          <>
            {/* Billing Cycle Switch */}
            <div className="flex items-center justify-center">
              <div className="p-1 bg-slate-100 rounded-2xl flex items-center border border-slate-200">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    billingCycle === 'monthly'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mensal
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    billingCycle === 'yearly'
                      ? 'bg-purple-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Anual</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-emerald-950 text-[10px] font-black">
                    -20% OFF
                  </span>
                </button>
              </div>
            </div>

            {/* Plan Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {SAAS_PLANS.map((p) => {
                const isSelected = selectedPlan.id === p.id;
                const price = billingCycle === 'yearly' ? p.priceYearly : p.priceMonthly;

                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedPlan(p)}
                    className={`relative rounded-2xl p-5 border-2 transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-purple-600 bg-purple-50/40 shadow-lg scale-[1.02]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {p.tag && (
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-[10px] font-black tracking-wider uppercase shadow-xs">
                        {p.tag}
                      </span>
                    )}

                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-slate-900">{p.name}</h3>
                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            isSelected ? 'border-purple-600 bg-purple-600 text-white' : 'border-slate-300'
                          }`}
                        >
                          {isSelected && <span className="material-symbols-outlined text-xs">check</span>}
                        </div>
                      </div>

                      <p className="text-xs text-slate-500 mt-1.5 min-h-[32px]">{p.description}</p>

                      <div className="my-4 pt-4 border-t border-slate-100">
                        <div className="flex items-baseline gap-1">
                          <span className="text-xs font-bold text-slate-500">R$</span>
                          <span className="text-3xl font-black text-slate-900">
                            {price.toFixed(2).replace('.', ',')}
                          </span>
                          <span className="text-xs text-slate-500">
                            /{billingCycle === 'yearly' ? 'ano' : 'mês'}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-purple-700 mt-1">
                          {p.maxProfessionals} • {p.maxAppointments}
                        </div>
                      </div>

                      <div className="space-y-2 pt-3 border-t border-slate-100">
                        {p.features.map((feat, fIdx) => (
                          <div key={fIdx} className="flex items-start gap-2 text-xs text-slate-700">
                            <span className="material-symbols-outlined text-sm text-emerald-600 shrink-0">
                              check_circle
                            </span>
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlan(p);
                        setIsCheckoutStep(true);
                      }}
                      className={`w-full mt-6 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-purple-700 hover:bg-purple-800 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                      }`}
                    >
                      Assinar {p.name}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Histórico Real de Faturas SaaS da Empresa */}
            <div className="pt-4 border-t border-slate-100">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                Faturas da Assinatura ({invoices.length})
              </h3>
              {isLoadingInvoices ? (
                <p className="text-xs text-slate-400">Carregando faturas...</p>
              ) : invoices.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhuma fatura gerada para esta empresa ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {invoices.slice(0, 5).map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{inv.planName}</span>
                        <span className="text-slate-500 ml-2">
                          ({inv.billingCycle === 'yearly' ? 'Anual' : 'Mensal'})
                        </span>
                        <span className="text-slate-400 ml-2">
                          {new Date(inv.createdAt).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-slate-900">
                          R$ {inv.amount.toFixed(2).replace('.', ',')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            inv.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : inv.status === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {inv.status === 'paid'
                            ? 'Pago'
                            : inv.status === 'pending'
                            ? 'Aguardando Confirmação'
                            : inv.status === 'refunded'
                            ? 'Estornado'
                            : 'Cancelado'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Checkout Step via PIX */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="flex flex-col items-center justify-center p-6 bg-slate-50 rounded-2xl border border-slate-200 text-center">
              <div className="w-56 h-56 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-center mb-4">
                <img
                  src={qrCodeUrl}
                  alt="QR Code Pix Assinatura"
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <span className="material-symbols-outlined text-purple-700 text-sm">qr_code_scanner</span>
                Escaneie com o app do seu banco
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="p-4 bg-purple-50 rounded-2xl border border-purple-200">
                <div className="text-xs text-purple-700 font-bold uppercase tracking-wider">Resumo do Plano</div>
                <div className="text-lg font-black text-slate-900 mt-0.5">
                  {selectedPlan.name} ({billingCycle === 'yearly' ? 'Anual' : 'Mensal'})
                </div>
                <div className="text-2xl font-black text-purple-900 mt-1">
                  R$ {currentPrice.toFixed(2).replace('.', ',')}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Código Pix Copia e Cola:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={pixCopiaECola}
                    className="w-full h-10 px-3 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono text-slate-600 truncate focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyPix}
                    className="px-4 h-10 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">content_copy</span>
                    Copiar
                  </button>
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <span className="material-symbols-outlined text-amber-700 shrink-0 text-base">info</span>
                <span>
                  Após realizar o Pix no seu banco, clique em <strong>Registrar Fatura / Já Paguei</strong> abaixo. A fatura ficará registrada para conferência e ativação oficial do plano pela administração.
                </span>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCheckoutStep(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Voltar aos Planos
                </button>

                <button
                  type="button"
                  disabled={isSubmittingInvoice}
                  onClick={handleCreatePendingInvoice}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-sm">receipt_long</span>
                  {isSubmittingInvoice ? 'Registrando fatura...' : 'Registrar Fatura / Já Paguei'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
