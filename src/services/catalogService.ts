import { supabase } from '../lib/supabase';
import { ServiceItem, Professional } from '../types';

const DEMO_BARBER_SERVICES = [
  'Corte Degradê na Tesoura & Máquina',
  'Barboterapia Tradicional com Toalha Quente',
];

const DEMO_CLINIC_SERVICES = [
  'Limpeza de Pele Profunda',
  'Botox Facial (Área Completa)',
  'Massagem Modeladora & Drenagem',
];

const DEMO_PROFS = [
  'Camilo Augusto',
  'Dra. Fernanda Lins',
  'Dra. Camila Duarte',
  'Barbeiro Principal',
  'Especialista Principal',
];

const isMockService = (s: any, tenantSlugOrName?: string) => {
  if (!s) return true;
  if (
    s.id === 'srv-barber-1' ||
    s.id === 'srv-barber-2' ||
    s.id === 'srv-barber-3' ||
    s.id === 'srv-barber-4' ||
    s.id === 'srv-clinic-1' ||
    s.id === 'srv-clinic-2' ||
    s.id === 'srv-clinic-3' ||
    s.id === 'srv-clinic-4'
  ) {
    return true;
  }

  // Se o tenant for customizado (ex: Barbearia do Zé), não exibe os serviços de demonstração do seed
  const normalized = (tenantSlugOrName || '').toLowerCase().trim();
  const isDomCamilo = normalized === 'dom-camilo' || normalized.includes('dom camilo');
  const isBellaVita = normalized === 'bella-vita' || normalized.includes('bella vita');

  if (!isDomCamilo && DEMO_BARBER_SERVICES.includes(s.name)) {
    return true;
  }
  if (!isBellaVita && DEMO_CLINIC_SERVICES.includes(s.name)) {
    return true;
  }

  return false;
};

const isMockProf = (p: any, tenantSlugOrName?: string) => {
  if (!p) return true;
  if (p.id === 'prof-barber-1' || p.id === 'prof-clinic-1') return true;

  const normalized = (tenantSlugOrName || '').toLowerCase().trim();
  const isDomCamilo = normalized === 'dom-camilo' || normalized.includes('dom camilo');
  const isBellaVita = normalized === 'bella-vita' || normalized.includes('bella vita');

  if (!isDomCamilo && p.name === 'Camilo Augusto') return true;
  if (!isBellaVita && (p.name === 'Dra. Fernanda Lins' || p.name === 'Dra. Camila Duarte')) return true;
  if (p.name === 'Barbeiro Principal' || p.name === 'Especialista Principal') return true;

  return false;
};

const isUuid = (str?: string): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
};

function getStoredServices(tenantId?: string, tenantSlugOrName?: string): ServiceItem[] {
  if (typeof window === 'undefined' || !tenantId) return [];
  const keysToTry: string[] = [`saas_services_${tenantId}`];
  if (tenantSlugOrName) {
    const cleanSlug = tenantSlugOrName.toLowerCase().trim();
    keysToTry.push(`saas_services_tenant-${cleanSlug}`);
    keysToTry.push(`saas_services_${cleanSlug}`);
  }

  for (const k of keysToTry) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((s) => !isMockService(s, tenantSlugOrName));
          if (valid.length > 0) return valid;
        }
      }
    } catch (e) {
      // ignore
    }
  }
  return [];
}

function saveStoredServices(services: ServiceItem[], tenantId?: string, tenantSlugOrName?: string) {
  if (typeof window === 'undefined' || !tenantId) return;
  try {
    const cleanList = services.filter((s) => !isMockService(s, tenantSlugOrName));
    localStorage.setItem(`saas_services_${tenantId}`, JSON.stringify(cleanList));
    if (tenantSlugOrName) {
      localStorage.setItem(`saas_services_tenant-${tenantSlugOrName.toLowerCase().trim()}`, JSON.stringify(cleanList));
    }
  } catch (e) {
    // ignore
  }
}

function getStoredProfessionals(tenantId?: string, tenantSlugOrName?: string): Professional[] {
  if (typeof window === 'undefined' || !tenantId) return [];
  const keysToTry: string[] = [`saas_profs_${tenantId}`];
  if (tenantSlugOrName) {
    const cleanSlug = tenantSlugOrName.toLowerCase().trim();
    keysToTry.push(`saas_profs_tenant-${cleanSlug}`);
    keysToTry.push(`saas_profs_${cleanSlug}`);
  }

  for (const k of keysToTry) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((p) => !isMockProf(p, tenantSlugOrName));
          if (valid.length > 0) return valid;
        }
      }
    } catch (e) {
      // ignore
    }
  }
  return [];
}

function saveStoredProfessionals(profs: Professional[], tenantId?: string, tenantSlugOrName?: string) {
  if (typeof window === 'undefined' || !tenantId) return;
  try {
    const cleanList = profs.filter((p) => !isMockProf(p, tenantSlugOrName));
    localStorage.setItem(`saas_profs_${tenantId}`, JSON.stringify(cleanList));
    if (tenantSlugOrName) {
      localStorage.setItem(`saas_profs_tenant-${tenantSlugOrName.toLowerCase().trim()}`, JSON.stringify(cleanList));
    }
  } catch (e) {
    // ignore
  }
}

/**
 * Busca estritamente e unicamente os serviços reais cadastrados para ESTA empresa no Supabase.
 */
export async function fetchServicesFromSupabase(tenantId?: string, tenantSlugOrName?: string): Promise<ServiceItem[]> {
  if (!tenantId) return [];

  // 1. Tenta buscar no Supabase por tenant_id direto
  try {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('created_at', { ascending: true });

    if (!error && data && data.length > 0) {
      const realServices = data
        .filter((row) => !isMockService(row, tenantSlugOrName))
        .map((row) => ({
          id: row.id,
          tenantId: row.tenant_id,
          name: row.name,
          category: row.category || 'Geral',
          duration: `${row.duration_minutes || 30} min`,
          price: Number(row.price) || 0,
          description: row.description || '',
        }));

      if (realServices.length > 0) {
        saveStoredServices(realServices, tenantId, tenantSlugOrName);
        return realServices;
      }
    }
  } catch (err) {
    console.warn(`Aviso ao consultar serviços por tenant_id ${tenantId}:`, err);
  }

  // 2. Tenta encontrar no Supabase pelo slug exato da empresa se o ID for temporário
  if (tenantSlugOrName) {
    try {
      const normalizedSlug = tenantSlugOrName.toLowerCase().trim();
      const { data: tenantData } = await supabase
        .from('tenants')
        .select('id, slug, name')
        .eq('slug', normalizedSlug)
        .maybeSingle();

      if (tenantData && isUuid(tenantData.id) && tenantData.id !== tenantId) {
        const { data: matchedServices, error: srvErr } = await supabase
          .from('services')
          .select('*')
          .eq('tenant_id', tenantData.id)
          .eq('is_active', true)
          .order('created_at', { ascending: true });

        if (!srvErr && matchedServices && matchedServices.length > 0) {
          const realServices = matchedServices
            .filter((row) => !isMockService(row, tenantSlugOrName))
            .map((row) => ({
              id: row.id,
              tenantId: row.tenant_id,
              name: row.name,
              category: row.category || 'Geral',
              duration: `${row.duration_minutes || 30} min`,
              price: Number(row.price) || 0,
              description: row.description || '',
            }));

          if (realServices.length > 0) {
            saveStoredServices(realServices, tenantId, tenantSlugOrName);
            return realServices;
          }
        }
      }
    } catch (err) {
      // ignore
    }
  }

  // 3. Fallback no armazenamento local estritamente deste tenant
  const local = getStoredServices(tenantId, tenantSlugOrName);
  return local || [];
}

/**
 * Cadastra um novo serviço real no Supabase estritamente vinculado ao tenantId informado.
 */
export async function createServiceInSupabase(
  tenantId: string,
  service: Omit<ServiceItem, 'id' | 'tenantId'>
): Promise<ServiceItem> {
  const durationNum = parseInt(service.duration?.replace(/\D/g, '') || '30', 10);
  const tempId = `srv-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  
  const newService: ServiceItem = {
    id: tempId,
    tenantId: tenantId,
    name: service.name,
    category: service.category || 'Geral',
    duration: `${durationNum} min`,
    price: Number(service.price) || 0,
    description: service.description || '',
  };

  // Salva no storage exclusivo deste tenant
  const existing = getStoredServices(tenantId);
  const updatedList = [...existing.filter(s => s.id !== tempId), newService];
  saveStoredServices(updatedList, tenantId);

  // Insere no banco Supabase
  const payload = {
    tenant_id: tenantId,
    name: service.name,
    category: service.category || 'Geral',
    duration_minutes: durationNum,
    price: service.price,
    description: service.description || '',
    is_active: true,
  };

  try {
    const { data, error } = await supabase
      .from('services')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      const persistedService: ServiceItem = {
        id: data.id,
        tenantId: data.tenant_id,
        name: data.name,
        category: data.category,
        duration: `${data.duration_minutes} min`,
        price: Number(data.price),
        description: data.description || '',
      };
      const syncList = updatedList.map(s => s.id === tempId ? persistedService : s);
      saveStoredServices(syncList, tenantId);
      return persistedService;
    }

    if (error) {
      console.warn('Aviso do Supabase ao salvar serviço:', error.message || error);
    }
  } catch (err: any) {
    console.warn('Exceção ao persistir serviço no Supabase:', err?.message || err);
  }

  return newService;
}

/**
 * Atualiza um serviço real no Supabase.
 */
export async function updateServiceInSupabase(
  id: string,
  service: Partial<Omit<ServiceItem, 'id' | 'tenantId'>>,
  tenantId?: string
): Promise<ServiceItem> {
  const durationNum = service.duration ? parseInt(service.duration.replace(/\D/g, '') || '30', 10) : undefined;

  if (tenantId) {
    const existing = getStoredServices(tenantId);
    const updatedList = existing.map((s) => {
      if (s.id === id) {
        return {
          ...s,
          ...service,
          duration: durationNum ? `${durationNum} min` : s.duration,
          price: service.price !== undefined ? Number(service.price) : s.price,
        };
      }
      return s;
    });
    saveStoredServices(updatedList, tenantId);
  }

  const payload: any = {
    updated_at: new Date().toISOString(),
  };

  if (service.name !== undefined) payload.name = service.name;
  if (service.category !== undefined) payload.category = service.category;
  if (service.price !== undefined) payload.price = service.price;
  if (service.description !== undefined) payload.description = service.description;
  if (durationNum !== undefined) payload.duration_minutes = durationNum;

  try {
    const { data, error } = await supabase
      .from('services')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (!error && data) {
      return {
        id: data.id,
        tenantId: data.tenant_id,
        name: data.name,
        category: data.category,
        duration: `${data.duration_minutes} min`,
        price: Number(data.price),
        description: data.description || '',
      };
    }
  } catch (err: any) {
    console.warn('Exceção ao atualizar serviço no Supabase:', err);
  }

  return {
    id,
    tenantId: tenantId || '',
    name: service.name || 'Serviço',
    category: service.category || 'Geral',
    duration: service.duration || '30 min',
    price: Number(service.price) || 0,
    description: service.description || '',
  };
}

/**
 * Exclui ou desativa um serviço real no Supabase.
 */
export async function deleteServiceInSupabase(id: string, tenantId?: string): Promise<void> {
  if (tenantId) {
    const existing = getStoredServices(tenantId);
    const filtered = existing.filter((s) => s.id !== id);
    saveStoredServices(filtered, tenantId);
  }

  try {
    const { error } = await supabase
      .from('services')
      .delete()
      .eq('id', id);

    if (error) {
      await supabase
        .from('services')
        .update({ is_active: false })
        .eq('id', id);
    }
  } catch (err) {
    console.warn('Aviso ao excluir serviço no Supabase:', err);
  }
}

/**
 * Busca estritamente os profissionais reais cadastrados no Supabase para o tenant.
 */
export async function fetchProfessionalsFromSupabase(tenantId?: string, tenantSlugOrName?: string): Promise<Professional[]> {
  if (!tenantId) return [];

  // 1. Tenta buscar no Supabase por tenant_id direto
  try {
    const { data, error } = await supabase
      .from('professionals')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('created_at', { ascending: true });

    if (!error && data && data.length > 0) {
      const realProfs = data
        .filter((row) => !isMockProf(row, tenantSlugOrName))
        .map((row) => {
          const initials = (row.name || 'Profissional')
            .split(' ')
            .map((n: string) => n[0])
            .slice(0, 2)
            .join('')
            .toUpperCase();

          return {
            id: row.id,
            tenantId: row.tenant_id,
            name: row.name,
            role: row.role || 'Especialista',
            initials,
            activeAppointments: 0,
            capacityPercent: 75,
            colorClass: row.color_class || 'bg-purple-600',
            photo: row.photo_url || undefined,
          };
        });

      if (realProfs.length > 0) {
        saveStoredProfessionals(realProfs, tenantId, tenantSlugOrName);
        return realProfs;
      }
    }
  } catch (err) {
    console.warn(`Aviso ao consultar profissionais por tenant_id ${tenantId}:`, err);
  }

  // 2. Tenta encontrar no Supabase pelo slug exato da empresa se o ID for temporário
  if (tenantSlugOrName) {
    try {
      const normalizedSlug = tenantSlugOrName.toLowerCase().trim();
      const { data: tenantData } = await supabase
        .from('tenants')
        .select('id, slug, name')
        .eq('slug', normalizedSlug)
        .maybeSingle();

      if (tenantData && isUuid(tenantData.id) && tenantData.id !== tenantId) {
        const { data: matchedProfs, error: profErr } = await supabase
          .from('professionals')
          .select('*')
          .eq('tenant_id', tenantData.id)
          .eq('is_active', true)
          .order('created_at', { ascending: true });

        if (!profErr && matchedProfs && matchedProfs.length > 0) {
          const realProfs = matchedProfs
            .filter((row) => !isMockProf(row, tenantSlugOrName))
            .map((row) => {
              const initials = (row.name || 'Profissional')
                .split(' ')
                .map((n: string) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();

              return {
                id: row.id,
                tenantId: row.tenant_id,
                name: row.name,
                role: row.role || 'Especialista',
                initials,
                activeAppointments: 0,
                capacityPercent: 75,
                colorClass: row.color_class || 'bg-purple-600',
                photo: row.photo_url || undefined,
              };
            });

          if (realProfs.length > 0) {
            saveStoredProfessionals(realProfs, tenantId, tenantSlugOrName);
            return realProfs;
          }
        }
      }
    } catch (err) {
      // ignore
    }
  }

  const local = getStoredProfessionals(tenantId, tenantSlugOrName);
  return local || [];
}

/**
 * Cadastra um profissional real no Supabase.
 */
export async function createProfessionalInSupabase(
  tenantId: string,
  prof: { name: string; role: string; phone?: string; email?: string; colorClass?: string; photo?: string }
): Promise<Professional> {
  const tempId = `prof-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const initials = (prof.name || 'Profissional')
    .split(' ')
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const newProf: Professional = {
    id: tempId,
    tenantId: tenantId,
    name: prof.name,
    role: prof.role || 'Especialista',
    initials,
    activeAppointments: 0,
    capacityPercent: 50,
    colorClass: prof.colorClass || 'bg-purple-600',
    photo: prof.photo || undefined,
  };

  const existing = getStoredProfessionals(tenantId);
  const updatedList = [...existing.filter(p => p.id !== tempId), newProf];
  saveStoredProfessionals(updatedList, tenantId);

  const payload = {
    tenant_id: tenantId,
    name: prof.name,
    role: prof.role || 'Especialista',
    phone: prof.phone || null,
    email: prof.email || null,
    color_class: prof.colorClass || 'bg-purple-600',
    photo_url: prof.photo || null,
    is_active: true,
  };

  try {
    const { data, error } = await supabase
      .from('professionals')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      const persistedProf: Professional = {
        id: data.id,
        tenantId: data.tenant_id,
        name: data.name,
        role: data.role || 'Especialista',
        initials,
        activeAppointments: 0,
        capacityPercent: 50,
        colorClass: data.color_class || 'bg-purple-600',
        photo: data.photo_url || undefined,
      };
      const syncList = updatedList.map(p => p.id === tempId ? persistedProf : p);
      saveStoredProfessionals(syncList, tenantId);
      return persistedProf;
    }
  } catch (err: any) {
    console.warn('Exceção ao cadastrar profissional no Supabase:', err);
  }

  return newProf;
}

/**
 * Atualiza um profissional real no Supabase.
 */
export async function updateProfessionalInSupabase(
  id: string,
  prof: { name?: string; role?: string; phone?: string; email?: string; colorClass?: string; photo?: string },
  tenantId?: string
): Promise<Professional> {
  if (tenantId) {
    const existing = getStoredProfessionals(tenantId);
    const updatedList = existing.map((p) => {
      if (p.id === id) {
        const name = prof.name ?? p.name;
        const initials = name
          .split(' ')
          .map((n: string) => n[0])
          .slice(0, 2)
          .join('')
          .toUpperCase();
        return {
          ...p,
          name,
          role: prof.role ?? p.role,
          initials,
          colorClass: prof.colorClass ?? p.colorClass,
          photo: prof.photo !== undefined ? prof.photo : p.photo,
        };
      }
      return p;
    });
    saveStoredProfessionals(updatedList, tenantId);
  }

  const payload: any = {
    updated_at: new Date().toISOString(),
  };

  if (prof.name !== undefined) payload.name = prof.name;
  if (prof.role !== undefined) payload.role = prof.role;
  if (prof.phone !== undefined) payload.phone = prof.phone || null;
  if (prof.email !== undefined) payload.email = prof.email || null;
  if (prof.colorClass !== undefined) payload.color_class = prof.colorClass;
  if (prof.photo !== undefined) payload.photo_url = prof.photo || null;

  try {
    const { data, error } = await supabase
      .from('professionals')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (!error && data) {
      const initials = (data.name || 'Profissional')
        .split(' ')
        .map((n: string) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

      return {
        id: data.id,
        tenantId: data.tenant_id,
        name: data.name,
        role: data.role || 'Especialista',
        initials,
        activeAppointments: 0,
        capacityPercent: 50,
        colorClass: data.color_class || 'bg-purple-600',
        photo: data.photo_url || undefined,
      };
    }
  } catch (err) {
    console.warn('Exceção ao atualizar profissional no Supabase:', err);
  }

  return {
    id,
    tenantId: tenantId || '',
    name: prof.name || 'Profissional',
    role: prof.role || 'Especialista',
    initials: 'PR',
    activeAppointments: 0,
    capacityPercent: 50,
    colorClass: prof.colorClass || 'bg-purple-600',
    photo: prof.photo || undefined,
  };
}

/**
 * Desativa ou remove um profissional real no Supabase.
 */
export async function deleteProfessionalInSupabase(id: string, tenantId?: string): Promise<void> {
  if (tenantId) {
    const existing = getStoredProfessionals(tenantId);
    const filtered = existing.filter((p) => p.id !== id);
    saveStoredProfessionals(filtered, tenantId);
  }

  try {
    const { error } = await supabase
      .from('professionals')
      .delete()
      .eq('id', id);

    if (error) {
      await supabase
        .from('professionals')
        .update({ is_active: false })
        .eq('id', id);
    }
  } catch (err) {
    console.warn('Aviso ao desativar profissional no Supabase:', err);
  }
}
