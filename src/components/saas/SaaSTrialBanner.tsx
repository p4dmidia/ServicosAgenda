import React, { useState } from 'react';
import { useTenant } from '../../context/TenantContext';

interface SaaSTrialBannerProps {
  onOpenUpgradeModal: () => void;
}

export const SaaSTrialBanner: React.FC<SaaSTrialBannerProps> = ({ onOpenUpgradeModal }) => {
  const { activeTenant } = useTenant();
  const [dismissed, setDismissed] = useState(false);

  // Calcula dias restantes de trial com base na data real trialEndsAt do banco
  const trialEndsAt = activeTenant?.trialEndsAt ? new Date(activeTenant.trialEndsAt) : null;
  const now = new Date();

  let daysRemaining = 7;
  let isTrialExpired = false;

  if (trialEndsAt && !Number.isNaN(trialEndsAt.getTime())) {
    const diffMs = trialEndsAt.getTime() - now.getTime();
    daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    isTrialExpired = diffMs <= 0;
  }

  const isSubscriptionActive = activeTenant?.subscriptionStatus === 'active';

  // Se já for assinante ativo ou tiver dispensado o aviso não crítico
  if (isSubscriptionActive) return null;
  if (dismissed && !isTrialExpired) return null;

  return (
    <div
      className={`w-full px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs border-b transition-all ${
        isTrialExpired
          ? 'bg-red-500 text-white border-red-600 font-semibold'
          : daysRemaining <= 2
          ? 'bg-amber-500 text-white border-amber-600'
          : 'bg-gradient-to-r from-purple-700 via-indigo-700 to-purple-800 text-white border-purple-900'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span className="material-symbols-outlined text-base animate-pulse">
          {isTrialExpired ? 'lock' : 'hourglass_top'}
        </span>
        <span>
          {isTrialExpired ? (
            <span>
              <strong>Período de teste expirado!</strong> Assine um plano para continuar recebendo agendamentos e disparando mensagens.
            </span>
          ) : (
            <span>
              Você está no <strong>período de testes gratuito (Trial de 7 dias)</strong>. Restam{' '}
              <strong>{daysRemaining} {daysRemaining === 1 ? 'dia' : 'dias'}</strong> de acesso completo.
            </span>
          )}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenUpgradeModal}
          className="px-3.5 py-1.5 rounded-lg bg-white text-purple-900 font-bold hover:bg-slate-100 transition-all shadow-2xs cursor-pointer text-xs"
        >
          {isTrialExpired ? 'Assinar Agora e Desbloquear' : 'Ver Planos & Assinar'}
        </button>

        {!isTrialExpired && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="p-1 hover:bg-white/20 rounded-md transition-colors cursor-pointer text-white/80"
            title="Fechar aviso temporariamente"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        )}
      </div>
    </div>
  );
};
