import { supabase } from '../lib/supabase';
import { Client } from '../types';

export function mapDbClientToAppClient(row: any): Client {
  const initials = (row.name || 'Cliente')
    .split(' ')
    .map((n: string) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name || 'Sem nome',
    phone: row.phone || '',
    email: row.email || '',
    photo: row.photo_url || undefined,
    initials: initials || 'CL',
    lastVisit: row.updated_at ? new Date(row.updated_at).toLocaleDateString('pt-BR') : 'Hoje',
    totalSpent: 0,
    status: (row.status || 'Novo') as Client['status'],
    favoriteService: row.notes || 'Procedimento Padrão',
  };
}

export async function fetchClientsFromSupabase(tenantId?: string, tenantSlugOrName?: string): Promise<Client[]> {
  if (!tenantId) return [];

  try {
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (!error && data) {
      return data.map(mapDbClientToAppClient);
    }
  } catch (error) {
    console.warn('Aviso ao buscar clientes do Supabase:', error);
  }

  return [];
}

export async function createClientInSupabase(
  clientData: {
    tenantId: string;
    name: string;
    phone: string;
    email?: string;
    favoriteService?: string;
    notes?: string;
  }
): Promise<Client> {
  const payload = {
    tenant_id: clientData.tenantId,
    name: clientData.name,
    phone: clientData.phone,
    email: clientData.email || null,
    notes: clientData.favoriteService || clientData.notes || null,
    status: 'Novo',
  };

  try {
    const { data, error } = await supabase
      .from('clients')
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      return mapDbClientToAppClient(data);
    }
  } catch (error) {
    console.warn('Aviso ao cadastrar cliente no Supabase (usando fallback):', error);
  }

  return mapDbClientToAppClient({
    id: `cli-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    tenant_id: clientData.tenantId,
    name: clientData.name,
    phone: clientData.phone,
    email: clientData.email,
    notes: clientData.favoriteService || clientData.notes,
    status: 'Novo',
    updated_at: new Date().toISOString(),
  });
}

export async function updateClientInSupabase(
  id: string,
  clientData: {
    name?: string;
    phone?: string;
    email?: string;
    status?: string;
    notes?: string;
  }
): Promise<Client> {
  const payload: any = {
    updated_at: new Date().toISOString(),
  };

  if (clientData.name !== undefined) payload.name = clientData.name;
  if (clientData.phone !== undefined) payload.phone = clientData.phone;
  if (clientData.email !== undefined) payload.email = clientData.email || null;
  if (clientData.status !== undefined) payload.status = clientData.status;
  if (clientData.notes !== undefined) payload.notes = clientData.notes;

  try {
    const { data, error } = await supabase
      .from('clients')
      .update(payload)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (!error && data) {
      return mapDbClientToAppClient(data);
    }
  } catch (error) {
    console.warn('Aviso ao atualizar cliente no Supabase:', error);
  }

  return mapDbClientToAppClient({
    id: id,
    tenant_id: '',
    name: clientData.name || 'Cliente',
    phone: clientData.phone || '',
    email: clientData.email || '',
    notes: clientData.notes || '',
    status: clientData.status || 'Ativo',
    updated_at: new Date().toISOString(),
  });
}

export async function deleteClientInSupabase(id: string): Promise<void> {
  try {
    await supabase
      .from('clients')
      .delete()
      .eq('id', id);
  } catch (error) {
    console.warn('Aviso ao excluir cliente no Supabase:', error);
  }
}
