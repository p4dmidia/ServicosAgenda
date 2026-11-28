import React from 'react';

export const AuthLoadingSplash: React.FC = () => {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[#0d121f] text-white">
      <div className="flex flex-col items-center gap-4 px-4">
        {/* Simple Brand Icon */}
        <div className="w-12 h-12 rounded-xl bg-purple-600 flex items-center justify-center shadow-md">
          <span className="material-symbols-outlined text-white text-[1.75rem]">
            calendar_month
          </span>
        </div>

        {/* Brand and loading text */}
        <div className="text-center">
          <h1 className="text-xl font-bold text-white tracking-tight">
            Serviços Agenda
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Carregando sistema...
          </p>
        </div>
      </div>
    </div>
  );
};
