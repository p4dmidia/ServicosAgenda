import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import { supabase } from '../lib/supabase';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTriggerToast: (msg: string) => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  onTriggerToast,
}) => {
  const { user, isSuperAdmin, activeMembership, refreshUserProfile, updatePassword } = useAuth();
  const { activeTenant } = useTenant();

  const [activeTab, setActiveTab] = useState<'dados' | 'seguranca'>('dados');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [customRole, setCustomRole] = useState('');

  // Segurança
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    if (isOpen && user) {
      const meta = user.user_metadata || {};
      setFullName(meta.full_name || user.email?.split('@')[0] || '');
      setPhone(meta.phone || '');
      setAvatarUrl(meta.avatar_url || '');
      setCustomRole(
        meta.custom_role ||
        (isSuperAdmin ? 'Super Administrador' : activeMembership?.role === 'owner' ? 'Proprietário(a)' : 'Gestor(a)')
      );
      setNewPassword('');
      setConfirmPassword('');
      setActiveTab('dados');
    }
  }, [isOpen, user, isSuperAdmin, activeMembership]);

  if (!isOpen) return null;

  const currentInitials = (fullName || user?.email || 'U')
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      onTriggerToast('O nome completo é obrigatório.');
      return;
    }

    setIsSavingProfile(true);
    try {
      // 1. Atualiza user_metadata no Supabase Auth
      const { error: authError } = await supabase.auth.updateUser({
        data: {
          full_name: fullName.trim(),
          phone: phone.trim(),
          avatar_url: avatarUrl.trim() || null,
          custom_role: customRole.trim(),
        },
      });

      if (authError) {
        console.warn('Aviso ao atualizar auth metadata:', authError.message);
      }

      // 2. Atualiza na tabela profiles
      if (user?.id) {
        try {
          await supabase.from('profiles').upsert({
            id: user.id,
            full_name: fullName.trim(),
            phone: phone.trim() || null,
            avatar_url: avatarUrl.trim() || null,
          });
        } catch (pErr) {
          console.warn('Aviso ao atualizar tabela profiles:', pErr);
        }
      }

      // 3. Atualiza cache local auth_active_user se existir
      try {
        const raw = localStorage.getItem('auth_active_user');
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.name = fullName.trim();
          parsed.phone = phone.trim();
          parsed.avatar_url = avatarUrl.trim() || null;
          localStorage.setItem('auth_active_user', JSON.stringify(parsed));
        }
      } catch (e) {}

      // 4. Recarrega perfil no contexto
      await refreshUserProfile();

      onTriggerToast('Perfil atualizado com sucesso!');
      onClose();
    } catch (err: any) {
      console.error('Erro ao salvar perfil:', err);
      onTriggerToast('Erro ao atualizar perfil.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      onTriggerToast('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      onTriggerToast('As senhas não coincidem.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.success) {
        onTriggerToast('Senha alterada com sucesso!');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        onTriggerToast(res.error || 'Erro ao alterar senha.');
      }
    } catch (err: any) {
      console.error('Erro ao alterar senha:', err);
      onTriggerToast('Erro ao alterar senha.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[99999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-[#eaedff] overflow-hidden flex flex-col my-auto max-h-[90vh]">
        {/* Header Modal com Avatar & Identificação */}
        <div className="p-6 bg-gradient-to-r from-purple-700 via-purple-600 to-indigo-600 text-white relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Fechar"
          >
            <span className="material-symbols-outlined text-[1.25rem]">close</span>
          </button>

          <div className="flex items-center gap-4">
            <div className="relative">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="w-16 h-16 rounded-2xl object-cover ring-4 ring-white/30 shadow-md"
                  onError={() => setAvatarUrl('')}
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-xl font-bold ring-4 ring-white/30 shadow-md">
                  {currentInitials}
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold leading-tight truncate">
                {fullName || 'Meu Perfil'}
              </h2>
              <p className="text-xs text-purple-100 truncate mt-0.5">
                {user?.email || 'usuario@servicosagenda.com'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-bold bg-white/20 text-white backdrop-blur-sm">
                  <span className="material-symbols-outlined text-[0.875rem]">verified_user</span>
                  {isSuperAdmin ? 'Super Admin' : activeMembership?.role === 'owner' ? 'Proprietário(a)' : 'Gestor(a)'}
                </span>
                {activeTenant?.name && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.6875rem] font-semibold bg-white/15 text-purple-100 truncate max-w-[200px]">
                    <span className="material-symbols-outlined text-[0.875rem]">storefront</span>
                    {activeTenant.name}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Tabs de Navegação Interna */}
        <div className="flex border-b border-[#eaedff] px-6 bg-slate-50">
          <button
            type="button"
            onClick={() => setActiveTab('dados')}
            className={`py-3 px-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'dados'
                ? 'border-[#7c3aed] text-[#7c3aed]'
                : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
            }`}
          >
            <span className="material-symbols-outlined text-[1.125rem]">badge</span>
            Dados do Perfil
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('seguranca')}
            className={`py-3 px-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'seguranca'
                ? 'border-[#7c3aed] text-[#7c3aed]'
                : 'border-transparent text-[#7b7487] hover:text-[#131b2e]'
            }`}
          >
            <span className="material-symbols-outlined text-[1.125rem]">lock</span>
            Segurança & Senha
          </button>
        </div>

        {/* Corpo do Formulário */}
        <div className="p-6 overflow-y-auto flex-1">
          {activeTab === 'dados' ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder="Seu nome"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">
                    E-mail da Conta
                  </label>
                  <input
                    type="email"
                    value={user?.email || ''}
                    disabled
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] bg-slate-100 text-slate-500 text-sm cursor-not-allowed"
                  />
                  <span className="text-[0.625rem] text-[#7b7487] mt-1 block">O e-mail é vinculado ao login Supabase</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#131b2e] mb-1">
                    WhatsApp / Telefone
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+55 11 99999-9999"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">
                  URL da Foto de Perfil (Avatar)
                </label>
                <input
                  type="url"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://exemplo.com/minha-foto.jpg"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                />
                <span className="text-[0.625rem] text-[#7b7487] mt-1 block">Insira o link direto de uma imagem para exibir sua foto</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">
                  Cargo / Título Profissional
                </label>
                <input
                  type="text"
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="Ex: Proprietária, Administradora, Cabeleireiro Master"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="pt-4 border-t border-[#eaedff] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#7b7487] hover:bg-[#f8f9fa] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-5 py-2.5 rounded-xl bg-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:bg-[#6b2fd8] transition-colors shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-2"
                >
                  {isSavingProfile ? (
                    <>
                      <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-base">save</span>
                      <span>Salvar Perfil</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-100 text-xs text-purple-900 leading-relaxed">
                Digite sua nova senha abaixo para atualizar a credencial de acesso à sua conta.
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">
                  Nova Senha
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo de 6 caracteres"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#131b2e] mb-1">
                  Confirmar Nova Senha
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#eaedff] text-sm focus:outline-none focus:border-[#7c3aed]"
                />
              </div>

              <div className="pt-4 border-t border-[#eaedff] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[#eaedff] text-xs font-semibold text-[#7b7487] hover:bg-[#f8f9fa] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition-colors shadow-sm disabled:opacity-50 cursor-pointer flex items-center gap-2"
                >
                  {isUpdatingPassword ? (
                    <>
                      <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                      <span>Atualizando Senha...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-base">lock_reset</span>
                      <span>Atualizar Senha</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
