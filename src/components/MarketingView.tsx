import React, { useState, useEffect, useMemo } from 'react';
import { useTenant } from '../context/TenantContext';
import { Client, Appointment, Service } from '../types';
import { sendZapiTextMessage } from '../services/zapiService';
import {
  MarketingCampaignItem,
  MarketingCouponItem,
  fetchCampaignsFromSupabase,
  createCampaignInSupabase,
  deleteCampaignInSupabase,
  fetchCouponsFromSupabase,
  createCouponInSupabase,
  deleteCouponInSupabase,
} from '../services/marketingService';

interface MarketingViewProps {
  clients?: Client[];
  appointments?: Appointment[];
  services?: Service[];
  onTriggerToast: (msg: string) => void;
  onOpenWhatsAppChat?: (phone?: string, name?: string) => void;
}

export const MarketingView: React.FC<MarketingViewProps> = ({
  clients = [],
  appointments = [],
  services = [],
  onTriggerToast,
  onOpenWhatsAppChat,
}) => {
  const { activeTenant } = useTenant();
  const [activeTab, setActiveTab] = useState<'campanhas' | 'cupons' | 'publicos'>('campanhas');
  const [isNewCampaignModalOpen, setIsNewCampaignModalOpen] = useState(false);
  const [isNewCouponModalOpen, setIsNewCouponModalOpen] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dynamic Audience Segmentation from Real Database
  const { inactiveClients, vipClients, birthdayClients, allClientsCount } = useMemo(() => {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Group appointments per client
    const clientSpendMap: Record<string, { total: number; lastDate: Date | null; count: number }> = {};

    clients.forEach((c) => {
      clientSpendMap[c.id || c.name] = { total: 0, lastDate: null, count: 0 };
    });

    appointments.forEach((a) => {
      const key = a.clientId || a.clientName;
      if (!key) return;
      if (!clientSpendMap[key]) {
        clientSpendMap[key] = { total: 0, lastDate: null, count: 0 };
      }
      const price = Number(a.price) || 0;
      clientSpendMap[key].total += price;
      clientSpendMap[key].count += 1;

      if (a.date) {
        const d = new Date(a.date);
        if (!isNaN(d.getTime())) {
          if (!clientSpendMap[key].lastDate || d > clientSpendMap[key].lastDate!) {
            clientSpendMap[key].lastDate = d;
          }
        }
      }
    });

    const inactives = clients.filter((c) => {
      const stats = clientSpendMap[c.id || c.name];
      if (!stats || stats.count === 0) return true;
      if (!stats.lastDate) return true;
      return stats.lastDate < thirtyDaysAgo;
    });

    const vips = clients.filter((c) => {
      const stats = clientSpendMap[c.id || c.name];
      return stats && (stats.total >= 150 || stats.count >= 2);
    });

    // Somente clientes com data de nascimento real cadastrada no mês atual
    const currentMonth = now.getMonth();
    const birthdays = clients.filter((c) => {
      if ((c as any).birthDate) {
        const b = new Date((c as any).birthDate);
        return !isNaN(b.getTime()) && b.getMonth() === currentMonth;
      }
      return false;
    });

    return {
      inactiveClients: inactives,
      vipClients: vips,
      birthdayClients: birthdays,
      allClientsCount: clients.length,
    };
  }, [clients, appointments]);

  // Campanhas e Cupons 100% do banco de dados real (marketing_campaigns e marketing_coupons)
  const [campaigns, setCampaigns] = useState<MarketingCampaignItem[]>([]);
  const [coupons, setCoupons] = useState<MarketingCouponItem[]>([]);

  useEffect(() => {
    if (!activeTenant?.id) {
      setCampaigns([]);
      setCoupons([]);
      setIsLoadingData(false);
      return;
    }

    let cancelled = false;
    setIsLoadingData(true);

    Promise.all([
      fetchCampaignsFromSupabase(activeTenant.id),
      fetchCouponsFromSupabase(activeTenant.id),
    ])
      .then(([loadedCampaigns, loadedCoupons]) => {
        if (cancelled) return;
        setCampaigns(loadedCampaigns);
        setCoupons(loadedCoupons);
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.error('Erro ao carregar campanhas e cupons:', err);
        onTriggerToast(err?.message || 'Erro ao carregar dados de marketing do banco de dados.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  // Form states para Nova Campanha
  const [campName, setCampName] = useState('');
  const [campSegment, setCampSegment] = useState('Sem retorno há mais de 30 dias');
  const [campMessage, setCampMessage] = useState(
    `Olá {nome}! Preparamos uma condição exclusiva para você na ${activeTenant?.name || 'nossa clínica'} esta semana. Responda esta mensagem para agendar com benefícios especiais! ✨`
  );

  // Form states para Novo Cupom
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percentual' | 'fixo'>('percentual');
  const [couponValue, setCouponValue] = useState('15');
  const [couponMax, setCouponMax] = useState('100');

  // KPIs
  const totalRevenueCampaigns = useMemo(() => {
    return campaigns.reduce((acc, c) => acc + c.revenueGenerated, 0);
  }, [campaigns]);

  const totalMessagesSent = useMemo(() => {
    return campaigns.reduce((acc, c) => acc + c.messagesSent, 0);
  }, [campaigns]);

  const totalConversions = useMemo(() => {
    return campaigns.reduce((acc, c) => acc + c.conversions, 0);
  }, [campaigns]);

  const conversionRate = totalMessagesSent > 0 ? ((totalConversions / totalMessagesSent) * 100).toFixed(1) : '0';

  const totalCouponUses = useMemo(() => {
    return coupons.reduce((acc, c) => acc + c.usedCount, 0);
  }, [coupons]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campName.trim() || !activeTenant?.id) return;

    let targetClients: Client[] = [];
    if (campSegment.includes('30 dias') || campSegment.toLowerCase().includes('inativ')) {
      targetClients = inactiveClients;
    } else if (campSegment.includes('VIP')) {
      targetClients = vipClients;
    } else if (campSegment.includes('Aniversariantes')) {
      targetClients = birthdayClients;
    } else {
      targetClients = clients;
    }

    const targetCount = targetClients.length;

    setIsSubmitting(true);
    try {
      // Disparo real via Z-API WhatsApp
      const tenantSettings = (activeTenant?.settings as any) || {};
      const zapiConfig = {
        instanceId: tenantSettings.zapiInstanceId,
        token: tenantSettings.zapiToken,
        clientToken: tenantSettings.zapiClientToken,
      };
      const portalUrl = `${window.location.origin}/portal/${activeTenant?.slug || ''}`;

      let sentSuccess = 0;
      const clientsWithPhone = targetClients.filter(
        (c) => c.phone && c.phone.replace(/\D/g, '').length >= 8
      );

      for (const client of clientsWithPhone) {
        const firstName = (client.name || 'Cliente').split(' ')[0];
        const formattedText = campMessage
          .replace(/\{nome\}|\{cliente\}/gi, firstName)
          .replace(/\{clinica\}|\{empresa\}|\{estabelecimento\}/gi, activeTenant?.name || 'nosso estabelecimento')
          .replace(/\{link\}/gi, portalUrl);

        try {
          const res = await sendZapiTextMessage({
            phone: client.phone,
            message: formattedText,
            config: zapiConfig,
          });
          if (res.success) {
            sentSuccess++;
          }
        } catch (err) {
          console.warn(`[Campanha] Erro ao disparar para ${client.name}:`, err);
        }
      }

      const savedCampaign = await createCampaignInSupabase(activeTenant.id, {
        name: campName.trim(),
        targetSegment: campSegment,
        targetCount,
        channel: 'WhatsApp',
        status: 'Ativa',
        messagesSent: sentSuccess,
        conversions: 0,
        revenueGenerated: 0,
        templateMessage: campMessage,
      });

      setCampaigns((prev) => [savedCampaign, ...prev]);
      setIsNewCampaignModalOpen(false);
      setCampName('');

      if (sentSuccess > 0) {
        onTriggerToast(`Campanha "${savedCampaign.name}" salva no banco e enviada para ${sentSuccess} WhatsApps!`);
      } else if (clientsWithPhone.length > 0) {
        onTriggerToast(`Campanha "${savedCampaign.name}" salva no banco. Nenhum disparo WhatsApp foi confirmado (verifique a conexão Z-API).`);
      } else {
        onTriggerToast(`Campanha "${savedCampaign.name}" salva no banco! Cadastre telefones nos clientes para disparo automático.`);
      }
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar campanha no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCampaign = async (id: string, name: string) => {
    if (!activeTenant?.id) return;
    try {
      await deleteCampaignInSupabase(activeTenant.id, id);
      setCampaigns((prev) => prev.filter((c) => c.id !== id));
      onTriggerToast(`Campanha "${name}" removida do banco de dados!`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao remover campanha do banco de dados.');
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponCode.trim() || !activeTenant?.id) return;

    setIsSubmitting(true);
    try {
      const savedCoupon = await createCouponInSupabase(activeTenant.id, {
        code: couponCode.toUpperCase().replace(/\s+/g, ''),
        type: couponType,
        value: parseFloat(couponValue) || 10,
        usedCount: 0,
        maxUses: parseInt(couponMax, 10) || 100,
        validUntil: '31/12/2026',
        status: 'Ativo',
      });

      setCoupons((prev) => [savedCoupon, ...prev]);
      setIsNewCouponModalOpen(false);
      setCouponCode('');
      onTriggerToast(`Cupom "${savedCoupon.code}" salvo no banco de dados!`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar cupom no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCoupon = async (id: string, code: string) => {
    if (!activeTenant?.id) return;
    try {
      await deleteCouponInSupabase(activeTenant.id, id);
      setCoupons((prev) => prev.filter((c) => c.id !== id));
      onTriggerToast(`Cupom "${code}" removido do banco de dados!`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao remover cupom do banco de dados.');
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Top Header */}
      <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#7c3aed] text-2xl">campaign</span>
            <h1 className="text-xl font-bold text-[#131b2e]">Campanhas de Marketing & Reengajamento</h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-purple-100 text-[#7c3aed]">
              WhatsApp Marketing
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#4a4455] mt-1">
            Recupere clientes inativos, crie cupons de desconto e preencha horários vagos da agenda de <b>{activeTenant?.name || 'sua empresa'}</b>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsNewCouponModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#eaedff] text-xs sm:text-sm font-semibold text-[#131b2e] hover:bg-[#f8f9fa] transition-all"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">confirmation_number</span>
            Novo Cupom
          </button>
          <button
            onClick={() => {
              setCampMessage(
                `Olá {nome}! Preparamos uma condição exclusiva para você na ${activeTenant?.name || 'nossa clínica'} esta semana. Responda esta mensagem para agendar com benefícios especiais! ✨`
              );
              setIsNewCampaignModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-semibold hover:bg-[#6b2fd8] transition-all shadow-sm"
            type="button"
          >
            <span className="material-symbols-outlined text-[1.125rem]">add_comment</span>
            Criar Campanha
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Faturamento Gerado</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">monetization_on</span>
            </div>
          </div>
          <p className="text-2xl font-black text-emerald-600 mt-2">
            R$ {totalRevenueCampaigns.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[0.6875rem] text-[#7b7487] font-medium mt-1 block">
            Retorno direto em consultas agendadas
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Mensagens Enviadas</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-[#7c3aed] flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">send</span>
            </div>
          </div>
          <p className="text-2xl font-black text-[#131b2e] mt-2">
            {totalMessagesSent} disparos
          </p>
          <span className="text-[0.6875rem] text-[#7c3aed] font-medium mt-1 block">
            Base de {allClientsCount} clientes cadastrados
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Taxa de Conversão</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">trending_up</span>
            </div>
          </div>
          <p className="text-2xl font-black text-[#131b2e] mt-2">
            {conversionRate}%
          </p>
          <span className="text-[0.6875rem] text-blue-700 font-medium mt-1 block">
            {totalConversions} agendamentos confirmados
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-[#eaedff] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7b7487] uppercase">Cupons Ativos</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-[1.125rem]">discount</span>
            </div>
          </div>
          <p className="text-2xl font-black text-[#131b2e] mt-2">
            {coupons.filter((c) => c.status === 'Ativo').length} códigos
          </p>
          <span className="text-[0.6875rem] text-amber-700 font-medium mt-1 block">
            Utilizados {totalCouponUses} vezes no total
          </span>
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="flex border-b border-[#e2e8f0] gap-4">
        <button
          onClick={() => setActiveTab('campanhas')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'campanhas'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">campaign</span>
          Campanhas Criadas ({campaigns.length})
        </button>

        <button
          onClick={() => setActiveTab('cupons')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'cupons'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">confirmation_number</span>
          Cupons & Promoções ({coupons.length})
        </button>

        <button
          onClick={() => setActiveTab('publicos')}
          className={`pb-3 font-semibold text-sm transition-colors border-b-2 flex items-center gap-2 ${
            activeTab === 'publicos'
              ? 'border-[#7c3aed] text-[#7c3aed]'
              : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
          }`}
          type="button"
        >
          <span className="material-symbols-outlined text-[1.125rem]">groups</span>
          Segmentação de Públicos
        </button>
      </div>

      {/* TAB 1: LISTA DE CAMPANHAS */}
      {activeTab === 'campanhas' && (
        <div className="bg-white rounded-2xl border border-[#eaedff] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#eaedff] flex justify-between items-center">
            <h3 className="text-sm font-bold text-[#131b2e]">Histórico e Desempenho de Disparos</h3>
            <span className="text-xs text-[#7b7487]">Mensagens humanizadas via WhatsApp</span>
          </div>

          {campaigns.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <span className="material-symbols-outlined text-4xl text-[#7c3aed] mb-2">campaign</span>
              <p className="font-bold text-[#131b2e] text-sm">Nenhuma campanha criada ainda</p>
              <p className="text-xs text-[#7b7487] mt-1">
                Clique no botão acima para criar sua primeira campanha de reengajamento.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#eaedff]">
              {campaigns.map((camp) => (
                <div key={camp.id} className="p-5 hover:bg-[#fcfdff] transition-colors space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-[#7c3aed] text-[1.25rem]">chat</span>
                      <h4 className="font-bold text-sm text-[#131b2e]">{camp.name}</h4>
                      <span
                        className={`text-[0.625rem] px-2 py-0.5 rounded-full font-bold uppercase ${
                          camp.status === 'Ativa'
                            ? 'bg-emerald-100 text-emerald-800'
                            : camp.status === 'Concluída'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {camp.status}
                      </span>
                    </div>

                    <span className="text-xs text-[#7b7487]">{camp.date}</span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#f8f9fa] border border-[#eaedff] text-xs text-[#4a4455] italic">
                    "{camp.templateMessage}"
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                    <div className="flex flex-wrap items-center gap-4 text-[#7b7487]">
                      <span>Público: <b className="text-[#131b2e]">{camp.targetSegment}</b></span>
                      <span>Disparados: <b className="text-[#131b2e]">{camp.messagesSent}</b></span>
                      <span>Agendamentos: <b className="text-emerald-600">{camp.conversions}</b></span>
                      <span>Receita: <b className="text-emerald-600">R$ {camp.revenueGenerated.toFixed(2)}</b></span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          let targetClients: Client[] = [];
                          if (camp.targetSegment.includes('30 dias') || camp.targetSegment.toLowerCase().includes('inativ')) {
                            targetClients = inactiveClients.length > 0 ? inactiveClients : clients;
                          } else if (camp.targetSegment.includes('VIP')) {
                            targetClients = vipClients.length > 0 ? vipClients : clients;
                          } else if (camp.targetSegment.includes('Aniversariantes')) {
                            targetClients = birthdayClients.length > 0 ? birthdayClients : clients;
                          } else {
                            targetClients = clients;
                          }

                          const tenantSettings = (activeTenant?.settings as any) || {};
                          const zapiConfig = {
                            instanceId: tenantSettings.zapiInstanceId,
                            token: tenantSettings.zapiToken,
                            clientToken: tenantSettings.zapiClientToken,
                          };
                          const portalUrl = `${window.location.origin}/portal/${activeTenant?.slug || ''}`;

                          const clientsWithPhone = targetClients.filter((c) => c.phone && c.phone.replace(/\D/g, '').length >= 8);
                          onTriggerToast(`Reenviando campanha para ${clientsWithPhone.length} contatos via WhatsApp...`);

                          let count = 0;
                          for (const c of clientsWithPhone) {
                            const firstName = (c.name || 'Cliente').split(' ')[0];
                            const msg = camp.templateMessage
                              .replace(/\{nome\}|\{cliente\}/gi, firstName)
                              .replace(/\{clinica\}|\{empresa\}|\{estabelecimento\}/gi, activeTenant?.name || 'nosso estabelecimento')
                              .replace(/\{link\}/gi, portalUrl);

                            try {
                              const res = await sendZapiTextMessage({ phone: c.phone, message: msg, config: zapiConfig });
                              if (res.success) count++;
                            } catch (e) {}
                          }

                          if (count > 0) {
                            onTriggerToast(`Campanha reenviada para ${count} WhatsApps com sucesso!`);
                          } else if (clientsWithPhone.length > 0 && onOpenWhatsAppChat) {
                            onOpenWhatsAppChat(clientsWithPhone[0].phone, clientsWithPhone[0].name);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#f2f3ff] text-[#7c3aed] font-bold text-xs hover:bg-[#7c3aed] hover:text-white transition-colors cursor-pointer"
                        type="button"
                      >
                        Reenviar via WhatsApp
                      </button>
                      <button
                        onClick={() => handleDeleteCampaign(camp.id, camp.name)}
                        className="p-1.5 rounded-lg text-[#7b7487] hover:text-red-600 hover:bg-red-50 transition-colors flex items-center justify-center"
                        type="button"
                        title="Excluir campanha"
                      >
                        <span className="material-symbols-outlined text-[1.125rem]">delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CUPONS DE DESCONTO */}
      {activeTab === 'cupons' && (
        coupons.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#eaedff] py-12 px-6 flex flex-col items-center justify-center text-center shadow-sm">
            <span className="material-symbols-outlined text-4xl text-[#7c3aed] mb-2">confirmation_number</span>
            <p className="font-bold text-[#131b2e] text-sm">
              {isLoadingData ? 'Carregando cupons...' : 'Nenhum cupom cadastrado ainda'}
            </p>
            <p className="text-xs text-[#7b7487] mt-1">
              Clique em "Novo Cupom" acima para criar seu primeiro código promocional no banco de dados.
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {coupons.map((coupon) => (
            <div
              key={coupon.id}
              className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-sm space-y-4 hover:border-[#7c3aed] transition-all relative overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-lg bg-[#f2f3ff] text-[#7c3aed] font-mono font-black text-sm border border-purple-100">
                  {coupon.code}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
                  {coupon.status}
                </span>
              </div>

              <div>
                <p className="text-2xl font-black text-[#131b2e]">
                  {coupon.type === 'percentual' ? `${coupon.value}% OFF` : `R$ ${coupon.value.toFixed(2)} OFF`}
                </p>
                <p className="text-xs text-[#7b7487] mt-1">
                  Válido até <b>{coupon.validUntil}</b>
                </p>
              </div>

              <div className="space-y-1.5 border-t border-[#eaedff] pt-3 text-xs">
                <div className="flex justify-between text-[#7b7487]">
                  <span>Usos registrados:</span>
                  <span className="font-bold text-[#131b2e]">{coupon.usedCount} de {coupon.maxUses}</span>
                </div>
                <div className="w-full h-1.5 bg-[#eaedff] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#7c3aed] rounded-full"
                    style={{ width: `${Math.min(100, (coupon.usedCount / coupon.maxUses) * 100)}%` }}
                  ></div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(coupon.code);
                    onTriggerToast(`Cupom ${coupon.code} copiado com sucesso!`);
                  }}
                  className="flex-1 py-2 rounded-xl bg-[#f8f9fa] text-[#131b2e] hover:bg-[#eaedff] font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[1rem]">content_copy</span>
                  Copiar Código
                </button>
                <button
                  onClick={() => handleDeleteCoupon(coupon.id, coupon.code)}
                  className="p-2 rounded-xl text-[#7b7487] hover:text-red-600 hover:bg-red-50 transition-colors flex items-center justify-center"
                  type="button"
                  title="Excluir cupom"
                >
                  <span className="material-symbols-outlined text-[1.125rem]">delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
        )
      )}

      {/* TAB 3: SEGMENTAÇÃO DE PÚBLICOS COM DADOS REAIS DO BANCO */}
      {activeTab === 'publicos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-rose-500">person_off</span>
                <h4 className="font-bold text-sm text-[#131b2e]">Clientes Inativos (+30 dias)</h4>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-xs">
                {inactiveClients.length} contatos reais
              </span>
            </div>
            <p className="text-xs text-[#4a4455] leading-relaxed">
              Clientes que não realizam atendimentos há mais de 30 dias na empresa <b>{activeTenant?.name || 'sua empresa'}</b>. Excelente público para campanhas de resgate com cupom promocional.
            </p>
            <button
              onClick={() => {
                setCampSegment('Sem retorno há mais de 30 dias');
                setIsNewCampaignModalOpen(true);
              }}
              className="w-full py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors"
              type="button"
            >
              Criar Campanha para Inativos ({inactiveClients.length})
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-amber-500">workspace_premium</span>
                <h4 className="font-bold text-sm text-[#131b2e]">Clientes VIP (Top Gastos)</h4>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold text-xs">
                {vipClients.length} contatos reais
              </span>
            </div>
            <p className="text-xs text-[#4a4455] leading-relaxed">
              Clientes com alto histórico de consumo na <b>{activeTenant?.name || 'sua empresa'}</b>. Público prioritário para novidades, clubes de assinatura e combos premium.
            </p>
            <button
              onClick={() => {
                setCampSegment('Clientes VIP (Frequentes)');
                setIsNewCampaignModalOpen(true);
              }}
              className="w-full py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors"
              type="button"
            >
              Criar Campanha para VIPs ({vipClients.length})
            </button>
          </div>
        </div>
      )}

      {/* MODAL NOVA CAMPANHA */}
      {isNewCampaignModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-[#eaedff] flex items-center justify-between bg-[#f8f9fa]">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">campaign</span>
                <h3 className="font-bold text-base text-[#131b2e]">Criar Disparo de Marketing</h3>
              </div>
              <button
                onClick={() => setIsNewCampaignModalOpen(false)}
                className="text-[#7b7487] hover:text-[#131b2e] p-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateCampaign} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Nome da Campanha</label>
                <input
                  type="text"
                  placeholder="Ex: Promoção Terça da Beleza"
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Público-Alvo Real</label>
                <select
                  value={campSegment}
                  onChange={(e) => setCampSegment(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                >
                  <option value="Sem retorno há mais de 30 dias">
                    Inativos (+30 dias sem retorno - {inactiveClients.length} clientes reais)
                  </option>
                  <option value="Clientes VIP (Frequentes)">
                    Clientes VIP (Top Gastos - {vipClients.length} clientes reais)
                  </option>
                  <option value="Aniversariantes do Mês">
                    Aniversariantes do Mês ({birthdayClients.length} clientes)
                  </option>
                  <option value="Todos os Clientes">
                    Base Completa ({allClientsCount} clientes cadastrados)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Texto da Mensagem (WhatsApp)</label>
                <textarea
                  rows={4}
                  value={campMessage}
                  onChange={(e) => setCampMessage(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                />
                <span className="text-[0.625rem] text-[#7b7487] mt-1 block">
                  Tags disponíveis: <b>{'{nome}'}</b>, <b>{'{clinica}'}</b>, <b>{'{link}'}</b>
                </span>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsNewCampaignModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#7b7487] hover:bg-[#f8f9fa]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm"
                >
                  Confirmar e Disparar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL NOVO CUPOM */}
      {isNewCouponModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 border-b border-[#eaedff] flex items-center justify-between bg-[#f8f9fa]">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#7c3aed]">confirmation_number</span>
                <h3 className="font-bold text-base text-[#131b2e]">Criar Cupom de Desconto</h3>
              </div>
              <button
                onClick={() => setIsNewCouponModalOpen(false)}
                className="text-[#7b7487] hover:text-[#131b2e] p-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[1.25rem]">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateCoupon} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Código do Cupom</label>
                <input
                  type="text"
                  placeholder="Ex: PROMO20, VERAO15"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs font-mono uppercase focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">Tipo de Desconto</label>
                  <select
                    value={couponType}
                    onChange={(e) => setCouponType(e.target.value as 'percentual' | 'fixo')}
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                  >
                    <option value="percentual">Porcentagem (%)</option>
                    <option value="fixo">Valor Fixo (R$)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">
                    {couponType === 'percentual' ? 'Porcentagem (%)' : 'Valor (R$)'}
                  </label>
                  <input
                    type="number"
                    value={couponValue}
                    onChange={(e) => setCouponValue(e.target.value)}
                    required
                    min="1"
                    className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs font-bold focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">Limite Máximo de Usos</label>
                <input
                  type="number"
                  value={couponMax}
                  onChange={(e) => setCouponMax(e.target.value)}
                  required
                  min="1"
                  className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#eaedff]">
                <button
                  type="button"
                  onClick={() => setIsNewCouponModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#7b7487] hover:bg-[#f8f9fa]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm"
                >
                  Criar Cupom
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
