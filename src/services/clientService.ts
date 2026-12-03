import { supabase } from '../lib/supabase';
import { Client } from '../types';
import { Database } from '../types/database.types';

export function mapDbClientToAppClient(row: any): Client {
  const initials = (row.name || 'Cliente')
    .split(' ')
    .filter(Boolean)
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

export async function fetchClientsFromSupabase(tenantId?: string, _tenantSlugOrName?: string): Promise<Client[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('clients')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar clientes no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar clientes.');
  }

  return (data || []).map(mapDbClientToAppClient);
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
    name: clientData.name.trim(),
    phone: clientData.phone.trim(),
    email: clientData.email?.trim() || null,
    notes: clientData.favoriteService || clientData.notes || null,
    status: 'Novo',
  };

  const { data, error } = await supabase
    .from('clients')
    .insert(payload)
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('Já existe um cliente cadastrado com este telefone nesta empresa.');
    }
    console.error('Erro ao cadastrar cliente no Supabase:', error);
    throw new Error(error.message || 'Não foi possível cadastrar o cliente no banco de dados.');
  }

  if (!data) {
    throw new Error('O servidor não retornou os dados do cliente cadastrado.');
  }

  return mapDbClientToAppClient(data);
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
  const payload: Database['public']['Tables']['clients']['Update'] = {
    updated_at: new Date().toISOString(),
  };

  if (clientData.name !== undefined) payload.name = clientData.name.trim();
  if (clientData.phone !== undefined) payload.phone = clientData.phone.trim();
  if (clientData.email !== undefined) payload.email = clientData.email.trim() || null;
  if (clientData.status !== undefined) payload.status = clientData.status;
  if (clientData.notes !== undefined) payload.notes = clientData.notes;

  const { data, error } = await supabase
    .from('clients')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao atualizar cliente no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível atualizar o cliente no banco de dados.');
  }

  return mapDbClientToAppClient(data);
}

export async function deleteClientInSupabase(id: string): Promise<void> {
  const { error } = await supabase
    .from('clients')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Erro ao excluir cliente no Supabase:', error);
    throw new Error(error.message || 'Não foi possível excluir o cliente no banco de dados.');
  }
}
