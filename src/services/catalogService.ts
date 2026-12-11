import { supabase } from '../lib/supabase';
import { ServiceItem, Professional } from '../types';
import { Database } from '../types/database.types';

function mapDbService(row: any): ServiceItem {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    category: row.category || 'Geral',
    duration: `${row.duration_minutes || 30} min`,
    price: Number(row.price) || 0,
    description: row.description || '',
    pricingMode: (row.pricing_mode === 'consultation' ? 'consultation' : 'fixed'),
    consultationModalities:
      Array.isArray(row.consultation_modalities) && row.consultation_modalities.length > 0
        ? row.consultation_modalities
        : ['presencial'],
    consultationFee: Number(row.consultation_fee) || 0,
    onlineMeetingUrl: row.online_meeting_url || undefined,
  };
}

function mapDbProfessional(row: any): Professional {
  const initials = (row.name || 'Profissional')
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    role: row.role || 'Especialista',
    initials: initials || 'PR',
    activeAppointments: 0,
    capacityPercent: 0,
    colorClass: row.color_class || 'bg-purple-600',
    photo: row.photo_url || undefined,
    phone: row.phone || undefined,
    email: row.email || undefined,
    registrationNumber: row.registration_number || undefined,
    specialties: Array.isArray(row.specialties) ? row.specialties : [],
    address: row.address || undefined,
    instagram: row.instagram || undefined,
    bio: row.bio || undefined,
  };
}

/**
 * Busca os serviços ativos diretamente no Supabase para o tenant informado.
 */
export async function fetchServicesFromSupabase(tenantId?: string, _tenantSlugOrName?: string): Promise<ServiceItem[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('services')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (error) {
    console.error(`Erro ao consultar serviços do tenant ${tenantId}:`, error);
    throw new Error(error.message || 'Erro ao carregar serviços.');
  }

  return (data || []).map(mapDbService);
}

/**
 * Cadastra um novo serviço real no Supabase vinculado ao tenantId informado.
 */
export async function createServiceInSupabase(
  tenantId: string,
  service: Omit<ServiceItem, 'id' | 'tenantId'>
): Promise<ServiceItem> {
  const durationNum = parseInt(service.duration?.replace(/\D/g, '') || '30', 10) || 30;

  const basePayload = {
    tenant_id: tenantId,
    name: service.name.trim(),
    category: service.category?.trim() || 'Geral',
    duration_minutes: durationNum,
    price: Number(service.price) || 0,
    description: service.description?.trim() || '',
    is_active: true,
  };

  const extendedPayload = {
    ...basePayload,
    pricing_mode: service.pricingMode || 'fixed',
    consultation_modalities:
      service.consultationModalities && service.consultationModalities.length > 0
        ? service.consultationModalities
        : ['presencial'],
    consultation_fee: Number(service.consultationFee) || 0,
    online_meeting_url: service.onlineMeetingUrl?.trim() || null,
  };

  let { data, error } = await supabase
    .from('services')
    .insert(extendedPayload)
    .select()
    .single();

  if (error && (error.code === '42703' || error.message?.includes('does not exist'))) {
    const fallback = await supabase
      .from('services')
      .insert(basePayload)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    console.error('Erro ao salvar serviço no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar o serviço no banco de dados.');
  }

  return mapDbService(data);
}

/**
 * Atualiza um serviço real no Supabase.
 */
export async function updateServiceInSupabase(
  id: string,
  service: Partial<Omit<ServiceItem, 'id' | 'tenantId'>>,
  _tenantId?: string
): Promise<ServiceItem> {
  const durationNum = service.duration
    ? parseInt(service.duration.replace(/\D/g, '') || '30', 10) || 30
    : undefined;

  const basePayload: Database['public']['Tables']['services']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (service.name !== undefined) basePayload.name = service.name.trim();
  if (service.category !== undefined) basePayload.category = service.category.trim();
  if (service.price !== undefined) basePayload.price = Number(service.price) || 0;
  if (service.description !== undefined) basePayload.description = service.description.trim();
  if (durationNum !== undefined) basePayload.duration_minutes = durationNum;

  const extendedPayload: Database['public']['Tables']['services']['Update'] = {
    ...basePayload,
  };
  if (service.pricingMode !== undefined) extendedPayload.pricing_mode = service.pricingMode;
  if (service.consultationModalities !== undefined) {
    extendedPayload.consultation_modalities =
      service.consultationModalities.length > 0 ? service.consultationModalities : ['presencial'];
  }
  if (service.consultationFee !== undefined) {
    extendedPayload.consultation_fee = Number(service.consultationFee) || 0;
  }
  if (service.onlineMeetingUrl !== undefined) {
    extendedPayload.online_meeting_url = service.onlineMeetingUrl.trim() || null;
  }

  let { data, error } = await supabase
    .from('services')
    .update(extendedPayload)
    .eq('id', id)
    .select()
    .single();

  if (error && (error.code === '42703' || error.message?.includes('does not exist'))) {
    const fallback = await supabase
      .from('services')
      .update(basePayload)
      .eq('id', id)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    console.error('Erro ao atualizar serviço no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível atualizar o serviço no banco de dados.');
  }

  return mapDbService(data);
}

/**
 * Exclui (ou desativa se houver agendamentos vinculados) um serviço real no Supabase.
 */
export async function deleteServiceInSupabase(id: string, _tenantId?: string): Promise<void> {
  const { error } = await supabase
    .from('services')
    .delete()
    .eq('id', id);

  if (error) {
    const { error: softErr } = await supabase
      .from('services')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (softErr) {
      console.error('Erro ao excluir/desativar serviço no Supabase:', softErr);
      throw new Error(softErr.message || 'Não foi possível remover o serviço.');
    }
  }
}

/**
 * Busca os profissionais ativos diretamente no Supabase para o tenant informado.
 */
export async function fetchProfessionalsFromSupabase(tenantId?: string, _tenantSlugOrName?: string): Promise<Professional[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('professionals')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (error) {
    console.error(`Erro ao consultar profissionais do tenant ${tenantId}:`, error);
    throw new Error(error.message || 'Erro ao carregar profissionais.');
  }

  return (data || []).map(mapDbProfessional);
}

export interface ProfessionalWriteInput {
  name: string;
  role: string;
  phone?: string;
  email?: string;
  registrationNumber?: string;
  specialties?: string[];
  address?: string;
  instagram?: string;
  bio?: string;
  colorClass?: string;
  photo?: string;
}

/**
 * Cadastra um profissional real no Supabase.
 */
export async function createProfessionalInSupabase(
  tenantId: string,
  prof: ProfessionalWriteInput
): Promise<Professional> {
  const basePayload = {
    tenant_id: tenantId,
    name: prof.name.trim(),
    role: prof.role?.trim() || 'Especialista',
    phone: prof.phone?.trim() || null,
    email: prof.email?.trim() || null,
    color_class: prof.colorClass || 'bg-purple-600',
    photo_url: prof.photo || null,
    is_active: true,
  };

  const extendedPayload = {
    ...basePayload,
    registration_number: prof.registrationNumber?.trim() || null,
    specialties: Array.isArray(prof.specialties)
      ? prof.specialties.map((s) => s.trim()).filter(Boolean)
      : [],
    address: prof.address?.trim() || null,
    instagram: prof.instagram?.trim() || null,
    bio: prof.bio?.trim() || null,
  };

  let { data, error } = await supabase
    .from('professionals')
    .insert(extendedPayload)
    .select()
    .single();

  if (error && (error.code === '42703' || error.message?.includes('does not exist'))) {
    const fallback = await supabase
      .from('professionals')
      .insert(basePayload)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    console.error('Erro ao cadastrar profissional no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível cadastrar o profissional no banco de dados.');
  }

  return mapDbProfessional(data);
}

/**
 * Atualiza um profissional real no Supabase.
 */
export async function updateProfessionalInSupabase(
  id: string,
  prof: Partial<ProfessionalWriteInput>,
  _tenantId?: string
): Promise<Professional> {
  const basePayload: Database['public']['Tables']['professionals']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (prof.name !== undefined) basePayload.name = prof.name.trim();
  if (prof.role !== undefined) basePayload.role = prof.role.trim();
  if (prof.phone !== undefined) basePayload.phone = prof.phone.trim() || null;
  if (prof.email !== undefined) basePayload.email = prof.email.trim() || null;
  if (prof.colorClass !== undefined) basePayload.color_class = prof.colorClass;
  if (prof.photo !== undefined) basePayload.photo_url = prof.photo || null;

  const extendedPayload: Database['public']['Tables']['professionals']['Update'] = {
    ...basePayload,
  };
  if (prof.registrationNumber !== undefined) {
    extendedPayload.registration_number = prof.registrationNumber.trim() || null;
  }
  if (prof.specialties !== undefined) {
    extendedPayload.specialties = prof.specialties.map((s) => s.trim()).filter(Boolean);
  }
  if (prof.address !== undefined) {
    extendedPayload.address = prof.address.trim() || null;
  }
  if (prof.instagram !== undefined) {
    extendedPayload.instagram = prof.instagram.trim() || null;
  }
  if (prof.bio !== undefined) {
    extendedPayload.bio = prof.bio.trim() || null;
  }

  let { data, error } = await supabase
    .from('professionals')
    .update(extendedPayload)
    .eq('id', id)
    .select()
    .single();

  if (error && (error.code === '42703' || error.message?.includes('does not exist'))) {
    const fallback = await supabase
      .from('professionals')
      .update(basePayload)
      .eq('id', id)
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    console.error('Erro ao atualizar profissional no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível atualizar o profissional no banco de dados.');
  }

  return mapDbProfessional(data);
}

/**
 * Exclui (ou desativa se houver agendamentos vinculados) um profissional real no Supabase.
 */
export async function deleteProfessionalInSupabase(id: string, _tenantId?: string): Promise<void> {
  const { error } = await supabase
    .from('professionals')
    .delete()
    .eq('id', id);

  if (error) {
    const { error: softErr } = await supabase
      .from('professionals')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (softErr) {
      console.error('Erro ao excluir/desativar profissional no Supabase:', softErr);
      throw new Error(softErr.message || 'Não foi possível remover o profissional.');
    }
  }
}
