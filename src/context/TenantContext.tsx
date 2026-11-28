import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Tenant, ScreenType } from '../types';
import {
  fetchTenantsFromSupabase,
  createTenantInSupabase,
  updateTenantInSupabase,
  mapDbTenantToAppTenant,
} from '../services/tenantService';
import { checkSupabaseConnection } from '../lib/supabase';
import { useAuth } from './AuthContext';

interface TenantContextType {
  tenants: Tenant[];
  activeTenant: Tenant | null;
  isImpersonating: boolean;
  isSupabaseConnected: boolean;
  isLoadingTenants: boolean;
  switchTenant: (tenantId: string) => void;
  switchTenantBySlug: (slug: string) => Tenant | undefined;
  getTenantBySlug: (slug: string) => Tenant | undefined;
  addTenant: (tenantData: Omit<Tenant, 'id' | 'createdAt' | 'activeAppointmentsCount'> & { activeProfessionalsCount?: number }) => Tenant;
  updateTenant: (id: string, updates: Partial<Tenant>) => Promise<void>;
  toggleTenantStatus: (id: string) => Promise<void>;
  impersonateTenant: (id: string, onNavigate?: (screen: ScreenType) => void) => void;
  returnToSuperAdmin: (onNavigate?: (screen: ScreenType) => void) => void;
  refreshTenants: () => Promise<void>;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, activeMembership, isSuperAdmin, tenantMemberships, loading: authLoading } = useAuth();

  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [isImpersonating, setIsImpersonating] = useState<boolean>(false);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState<boolean>(false);
  const [isLoadingTenants, setIsLoadingTenants] = useState<boolean>(true);

  // Sync activeTenantId and tenants with activeMembership when authenticated session resolves
  useEffect(() => {
    if (authLoading) return;

    if (activeMembership?.tenants && !isImpersonating) {
      const membershipTenant = mapDbTenantToAppTenant(activeMembership.tenants);

      setTenants((prev) => {
        if (isSuperAdmin) {
          const existing = prev.find((t) => t.id === membershipTenant.id);
          if (existing) {
            const merged: Tenant = {
              ...membershipTenant,
              ...existing,
              settings: {
                ...membershipTenant.settings,
                ...existing.settings,
                campaigns: (existing.settings?.campaigns && existing.settings.campaigns.length > 0)
                  ? existing.settings.campaigns
                  : membershipTenant.settings?.campaigns,
                coupons: (existing.settings?.coupons && existing.settings.coupons.length > 0)
                  ? existing.settings.coupons
                  : membershipTenant.settings?.coupons,
              },
            };
            return prev.map((t) => (t.id === membershipTenant.id ? merged : t));
          }
          return [membershipTenant, ...prev];
        }

        // For regular users (non-super-admin), isolate strictly to their actual memberships
        const membershipList = (tenantMemberships || [])
          .map((m) => (m.tenants ? mapDbTenantToAppTenant(m.tenants) : null))
          .filter((t): t is Tenant => Boolean(t));

        if (membershipList.length > 0) {
          const map = new Map<string, Tenant>();
          membershipList.forEach((t) => map.set(t.id, t));
          map.set(membershipTenant.id, membershipTenant);
          return Array.from(map.values());
        }

        return [membershipTenant];
      });

      setActiveTenantId(membershipTenant.id);
      setIsLoadingTenants(false);
    } else if (!user && !isImpersonating) {
      setActiveTenantId(null);
    }
  }, [authLoading, user, activeMembership, isImpersonating, isSuperAdmin, tenantMemberships]);

  // Sync with Supabase
  const refreshTenants = useCallback(async () => {
    setIsLoadingTenants(true);
    try {
      const ping = await checkSupabaseConnection();
      setIsSupabaseConnected(ping.connected);

      if (ping.connected) {
        const remoteTenants = await fetchTenantsFromSupabase();
        if (remoteTenants && remoteTenants.length > 0) {
          // Non-super-admins with memberships only see tenants that belong to their memberships
          let resolvedTenants = remoteTenants;
          if (!isSuperAdmin && activeMembership?.tenant_id) {
            const allowedIds = new Set(
              (tenantMemberships || []).map((m) => m.tenant_id).concat(activeMembership.tenant_id)
            );
            resolvedTenants = remoteTenants.filter((t) => allowedIds.has(t.id));
          }

          if (resolvedTenants.length > 0) {
            setTenants((prev) => {
              const map = new Map<string, Tenant>();
              resolvedTenants.forEach((t) => {
                const existingLocal = prev.find((p) => p.id === t.id);
                if (existingLocal) {
                  map.set(t.id, {
                    ...t,
                    ...existingLocal,
                    settings: {
                      ...t.settings,
                      ...existingLocal.settings,
                      campaigns: (existingLocal.settings?.campaigns && existingLocal.settings.campaigns.length > 0)
                        ? existingLocal.settings.campaigns
                        : t.settings?.campaigns,
                      coupons: (existingLocal.settings?.coupons && existingLocal.settings.coupons.length > 0)
                        ? existingLocal.settings.coupons
                        : t.settings?.coupons,
                    },
                  });
                } else {
                  map.set(t.id, t);
                }
              });

              if (isSuperAdmin) {
                prev.forEach((t) => {
                  if (!map.has(t.id)) map.set(t.id, t);
                });
              }
              return Array.from(map.values());
            });

            setActiveTenantId((currentId) => {
              if (currentId && resolvedTenants.some((t) => t.id === currentId)) {
                return currentId;
              }
              const matchByMembership = resolvedTenants.find(
                (t) =>
                  t.id === activeMembership?.tenant_id ||
                  (activeMembership?.tenants?.slug && t.slug === activeMembership.tenants.slug)
              );
              if (matchByMembership) {
                return matchByMembership.id;
              }
              return resolvedTenants[0]?.id || null;
            });
          } else if (!activeMembership?.tenants) {
            setTenants([]);
            setActiveTenantId(null);
          }
        } else if (!activeMembership?.tenants) {
          setTenants([]);
          setActiveTenantId(null);
        }
      }
    } catch (err) {
      console.warn('Falha ao sincronizar com Supabase:', err);
    } finally {
      setIsLoadingTenants(false);
    }
  }, [activeMembership, isSuperAdmin, tenantMemberships]);

  useEffect(() => {
    if (!authLoading) {
      refreshTenants();
    }
  }, [authLoading, refreshTenants]);

  useEffect(() => {
    try {
      if (tenants.length > 0) {
        localStorage.setItem('saas_tenants', JSON.stringify(tenants));
      } else {
        localStorage.removeItem('saas_tenants');
      }
    } catch (e) {}
  }, [tenants]);

  useEffect(() => {
    try {
      if (activeTenantId) {
        localStorage.setItem('saas_active_tenant_id', activeTenantId);
      } else {
        localStorage.removeItem('saas_active_tenant_id');
      }
    } catch (e) {}
  }, [activeTenantId]);

  const activeTenant = useMemo<Tenant | null>(() => {
    if (activeTenantId) {
      const fromList = tenants.find((t) => t.id === activeTenantId);
      if (fromList) return fromList;
    }
    if (activeMembership?.tenants) {
      const mapped = mapDbTenantToAppTenant(activeMembership.tenants);
      try {
        const rawSettings = localStorage.getItem(`saas_tenant_settings_${mapped.id}`);
        if (rawSettings) {
          const parsed = JSON.parse(rawSettings);
          mapped.settings = { ...mapped.settings, ...parsed };
        }
      } catch (e) {}
      return mapped;
    }
    return tenants[0] || null;
  }, [tenants, activeTenantId, activeMembership]);

  const switchTenant = (tenantId: string) => {
    const found = tenants.find((t) => t.id === tenantId);
    if (found) {
      setActiveTenantId(found.id);
    }
  };

  const getTenantBySlug = useCallback(
    (slug: string) => {
      const normalized = (slug || '').toLowerCase().trim();
      return tenants.find((t) => t.slug.toLowerCase() === normalized);
    },
    [tenants]
  );

  const switchTenantBySlug = useCallback(
    (slug: string) => {
      const found = getTenantBySlug(slug);
      if (found) {
        setActiveTenantId(found.id);
        return found;
      }
      return undefined;
    },
    [getTenantBySlug]
  );

  const addTenant = (
    tenantData: Omit<Tenant, 'id' | 'createdAt' | 'activeAppointmentsCount'> & { activeProfessionalsCount?: number }
  ): Tenant => {
    const tempId = `temp-${Date.now()}`;
    const optimisticTenant: Tenant = {
      ...tenantData,
      id: tempId,
      createdAt: new Date().toLocaleDateString('pt-BR'),
      activeAppointmentsCount: 0,
      activeProfessionalsCount: tenantData.activeProfessionalsCount || 0,
    };

    setTenants((prev) => [optimisticTenant, ...prev]);

    createTenantInSupabase(tenantData)
      .then((created) => {
        setTenants((prev) =>
          prev.map((t) => (t.id === tempId ? created : t))
        );
        if (activeTenantId === tempId) {
          setActiveTenantId(created.id);
        }
      })
      .catch((err) => {
        console.error('Falha ao salvar tenant no Supabase:', err);
      });

    return optimisticTenant;
  };

  const updateTenant = async (id: string, updates: Partial<Tenant>) => {
    setTenants((prev) => {
      const exists = prev.some((t) => t.id === id);
      let updated: Tenant[];
      if (exists) {
        updated = prev.map((t) => {
          if (t.id === id) {
            return {
              ...t,
              ...updates,
              settings: updates.settings
                ? { ...t.settings, ...updates.settings }
                : t.settings,
            };
          }
          return t;
        });
      } else if (activeTenant?.id === id) {
        const merged: Tenant = {
          ...activeTenant,
          ...updates,
          id,
          settings: updates.settings
            ? { ...activeTenant.settings, ...updates.settings }
            : activeTenant.settings,
        };
        updated = [merged, ...prev];
      } else {
        updated = prev;
      }
      try {
        if (updated.length > 0) {
          localStorage.setItem('saas_tenants', JSON.stringify(updated));
        }
      } catch (e) {}
      return updated;
    });

    setActiveTenantId(id);

    try {
      if (updates.settings) {
        localStorage.setItem(`saas_tenant_settings_${id}`, JSON.stringify(updates.settings));
      }
      localStorage.setItem(`saas_tenant_data_${id}`, JSON.stringify(updates));

      const rawUser = localStorage.getItem('auth_active_user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed.tenant && (parsed.tenant.id === id || parsed.tenant.slug === updates.slug)) {
          parsed.tenant = {
            ...parsed.tenant,
            ...updates,
            settings: { ...parsed.tenant.settings, ...(updates.settings || {}) },
          };
          localStorage.setItem('auth_active_user', JSON.stringify(parsed));
        }
      }
    } catch (e) {}

    try {
      await updateTenantInSupabase(id, updates);
    } catch (err) {
      console.warn('Aviso ao sincronizar tenant com Supabase:', err);
    }
  };

  const toggleTenantStatus = async (id: string) => {
    const target = tenants.find((t) => t.id === id);
    if (!target) return;

    const newStatus = target.status === 'ativo' ? 'suspenso' : 'ativo';

    setTenants((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, status: newStatus } : t
      )
    );

    try {
      await updateTenantInSupabase(id, { status: newStatus });
    } catch (err) {
      console.error('Falha ao alternar status do tenant no Supabase:', err);
    }
  };

  const impersonateTenant = (id: string, onNavigate?: (screen: ScreenType) => void) => {
    switchTenant(id);
    setIsImpersonating(true);
    if (onNavigate) {
      onNavigate('visao-geral');
    }
  };

  const returnToSuperAdmin = (onNavigate?: (screen: ScreenType) => void) => {
    setIsImpersonating(false);
    if (onNavigate) {
      onNavigate('super-admin');
    }
  };

  return (
    <TenantContext.Provider
      value={{
        tenants,
        activeTenant,
        isImpersonating,
        isSupabaseConnected,
        isLoadingTenants,
        switchTenant,
        switchTenantBySlug,
        getTenantBySlug,
        addTenant,
        updateTenant,
        toggleTenantStatus,
        impersonateTenant,
        returnToSuperAdmin,
        refreshTenants,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = (): TenantContextType => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
};
