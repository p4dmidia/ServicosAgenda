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
    capacityPercent: 75,
    colorClass: row.color_class || 'bg-purple-600',
    photo: row.photo_url || undefined,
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

  const payload = {
    tenant_id: tenantId,
    name: service.name.trim(),
    category: service.category?.trim() || 'Geral',
    duration_minutes: durationNum,
    price: Number(service.price) || 0,
    description: service.description?.trim() || '',
    is_active: true,
  };

  const { data, error } = await supabase
    .from('services')
    .insert(payload)
    .select()
    .single();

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

  const payload: Database['public']['Tables']['services']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (service.name !== undefined) payload.name = service.name.trim();
  if (service.category !== undefined) payload.category = service.category.trim();
  if (service.price !== undefined) payload.price = Number(service.price) || 0;
  if (service.description !== undefined) payload.description = service.description.trim();
  if (durationNum !== undefined) payload.duration_minutes = durationNum;

  const { data, error } = await supabase
    .from('services')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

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

/**
 * Cadastra um profissional real no Supabase.
 */
export async function createProfessionalInSupabase(
  tenantId: string,
  prof: { name: string; role: string; phone?: string; email?: string; colorClass?: string; photo?: string }
): Promise<Professional> {
  const payload = {
    tenant_id: tenantId,
    name: prof.name.trim(),
    role: prof.role?.trim() || 'Especialista',
    phone: prof.phone?.trim() || null,
    email: prof.email?.trim() || null,
    color_class: prof.colorClass || 'bg-purple-600',
    photo_url: prof.photo || null,
    is_active: true,
  };

  const { data, error } = await supabase
    .from('professionals')
    .insert(payload)
    .select()
    .single();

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
  prof: { name?: string; role?: string; phone?: string; email?: string; colorClass?: string; photo?: string },
  _tenantId?: string
): Promise<Professional> {
  const payload: Database['public']['Tables']['professionals']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (prof.name !== undefined) payload.name = prof.name.trim();
  if (prof.role !== undefined) payload.role = prof.role.trim();
  if (prof.phone !== undefined) payload.phone = prof.phone.trim() || null;
  if (prof.email !== undefined) payload.email = prof.email.trim() || null;
  if (prof.colorClass !== undefined) payload.color_class = prof.colorClass;
  if (prof.photo !== undefined) payload.photo_url = prof.photo || null;

  const { data, error } = await supabase
    .from('professionals')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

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
