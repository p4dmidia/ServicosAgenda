import React, { useState, useEffect } from 'react';
import { useTenant } from '../context/TenantContext';
import { useAuth } from '../context/AuthContext';
import {
  SupportTicketItem,
  fetchSupportTicketsFromSupabase,
  createSupportTicketInSupabase,
} from '../services/supportService';

interface AjudaSuporteViewProps {
  onTriggerToast: (msg: string) => void;
  onOpenWhatsAppChat?: (phone?: string, name?: string) => void;
}

export const AjudaSuporteView: React.FC<AjudaSuporteViewProps> = ({
  onTriggerToast,
  onOpenWhatsAppChat,
}) => {
  const { activeTenant } = useTenant();
  const { user } = useAuth();
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);

  useEffect(() => {
    if (!activeTenant?.id) {
      setTickets([]);
      return;
    }
    let isMounted = true;
    fetchSupportTicketsFromSupabase(activeTenant.id)
      .then((list) => {
        if (isMounted) setTickets(list);
      })
      .catch((err) => {
        console.error('Erro ao carregar chamados:', err);
      });
    return () => {
      isMounted = false;
    };
  }, [activeTenant?.id]);

  const handleOpenSupportWhatsApp = () => {
    const msg = `Olá suporte P4D Mídia! Sou da ${activeTenant?.name || 'minha empresa'} e preciso de ajuda com o sistema Serviços Agenda.`;
    navigator.clipboard?.writeText(msg);
    if (onOpenWhatsAppChat) {
      onOpenWhatsAppChat('+55 11 99999-0000', 'Suporte P4D Mídia');
    }
    onTriggerToast('Canal do suporte acionado via WhatsApp!');
  };

  const handleSendTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !activeTenant?.id) return;

    setIsSubmitting(true);
    try {
      const created = await createSupportTicketInSupabase({
        tenantId: activeTenant.id,
        userId: user?.id,
        subject: ticketSubject.trim(),
        description: ticketDesc.trim(),
      });
      setTickets((prev) => [created, ...prev]);
      setTicketSubject('');
      setTicketDesc('');
      onTriggerToast('Chamado salvo no banco de dados com sucesso!');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao registrar chamado no banco de dados.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#7c3aed] text-2xl">help</span>
            <h1 className="text-xl font-bold text-[#131b2e]">Central de Ajuda & Suporte</h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
              Suporte Ativo
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#4a4455] mt-1">
            Documentação operacional, chamados registrados no banco e atendimento direto com o time da <b>P4D Mídia</b>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenSupportWhatsApp}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#25d366] text-white text-xs sm:text-sm font-bold hover:bg-[#20bd5a] transition-all shadow-sm cursor-pointer"
        >
          <span className="material-symbols-outlined text-[1.125rem]">chat</span>
          WhatsApp do Suporte
        </button>
      </div>

      {/* Grid FAQ + Abrir Chamado */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* FAQ + Histórico de Chamados - 7 colunas */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-[#131b2e]">Meus Chamados Registrados ({tickets.length})</h3>
            {tickets.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#f8f9fa] border border-[#eaedff] text-center text-xs text-[#7b7487]">
                Nenhum chamado aberto até o momento. Use o formulário ao lado para enviar uma solicitação.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {tickets.map((t) => (
                  <div key={t.id} className="p-3.5 rounded-xl bg-[#f8f9fa] border border-[#eaedff] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-xs sm:text-sm text-[#131b2e]">{t.subject}</p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-[#7c3aed]">
                        {t.status}
                      </span>
                    </div>
                    {t.description && (
                      <p className="text-xs text-[#4a4455] leading-relaxed">{t.description}</p>
                    )}
                    <p className="text-[11px] text-[#7b7487]">Registrado em: {t.createdAt}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-[#131b2e]">Perguntas Frequentes (FAQ)</h3>

            <div className="space-y-3">
              {[
                {
                  q: 'Como alterar o número do WhatsApp que envia os lembretes?',
                  a: 'Acesse a aba WhatsApp Pro > Conexão QR Code e escaneie o código com o aparelho da clínica.',
                },
                {
                  q: 'Como funciona a cobrança de sinal Pix no agendamento online?',
                  a: 'Na aba Agendamento Online ou Gateway & Pix, ative a opção de sinal e defina o valor ou percentual.',
                },
                {
                  q: 'Os profissionais têm acesso ao financeiro completo da clínica?',
                  a: 'Não. Cada empresa tem seus dados isolados e as permissões são controladas por perfil de acesso.',
                },
                {
                  q: 'O que acontece quando o cliente não comparece (No-Show)?',
                  a: 'Basta marcar o status do agendamento como "Não Compareceu" na Agenda.',
                },
              ].map((item, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-[#f8f9fa] border border-[#eaedff] space-y-1">
                  <p className="font-bold text-xs sm:text-sm text-[#131b2e]">{item.q}</p>
                  <p className="text-xs text-[#4a4455] leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Formulário de Chamado - 5 colunas */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#eaedff] p-6 shadow-sm space-y-4 h-fit">
          <h3 className="text-base font-bold text-[#131b2e]">Abrir Chamado Interno</h3>
          <p className="text-xs text-[#7b7487]">Envie sua solicitação diretamente para o banco de suporte da equipe.</p>

          <form onSubmit={handleSendTicket} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">Assunto / Tópico</label>
              <input
                type="text"
                placeholder="Ex: Dúvida na emissão de comissões"
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#131b2e] mb-1">Descrição Detalhada</label>
              <textarea
                rows={4}
                placeholder="Explique o que deseja ou informe detalhes do ocorrido..."
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#eaedff] text-xs focus:outline-none focus:border-[#7c3aed]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Registrando chamado...' : 'Registrar Solicitação'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
