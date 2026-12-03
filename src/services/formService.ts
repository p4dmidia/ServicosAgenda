import { CustomForm, FormSubmission, ServiceItem } from '../types';
import { supabase } from '../lib/supabase';

const isUuid = (str?: string): boolean =>
  Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

function mapDbFormToApp(row: any): CustomForm {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    title: row.title,
    description: row.description || '',
    category: (row.category || 'personalizado') as CustomForm['category'],
    linkedServiceIds: Array.isArray(row.linked_service_ids) ? row.linked_service_ids : [],
    isRequired: Boolean(row.is_required),
    hasProductDataSection: Boolean(row.has_product_data_section),
    active: Boolean(row.active),
    sections: Array.isArray(row.sections) ? row.sections : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDbSubmissionToApp(row: any): FormSubmission {
  return {
    id: row.id,
    formId: row.form_id || '',
    formTitle: row.form_title,
    tenantId: row.tenant_id,
    clientId: row.client_id || '',
    clientName: row.client_name,
    clientPhone: row.client_phone || '',
    clientEmail: row.client_email || undefined,
    serviceId: row.service_id || undefined,
    serviceName: row.service_name || undefined,
    professionalName: row.professional_name || undefined,
    appointmentId: row.appointment_id || undefined,
    answers: (row.answers as Record<string, any>) || {},
    productData: row.product_data || undefined,
    signatureAccepted: Boolean(row.signature_accepted),
    status: (row.status || 'completo') as FormSubmission['status'],
    createdAt: row.created_at,
  };
}

// ==============================================================================
// TEMPLATES PRONTOS (USADOS SOMENTE QUANDO O USUÁRIO CLICA EM "RESTAURAR MODELOS")
// ==============================================================================
export function getDefaultFormTemplates(tenantId: string, services: ServiceItem[] = []): CustomForm[] {
  const botoxServiceIds = services
    .filter((s) => /botox|toxina|injet|preench/i.test(s.name))
    .map((s) => s.id);

  const laserServiceIds = services
    .filter((s) => /laser|depila|epila/i.test(s.name))
    .map((s) => s.id);

  const now = new Date().toISOString();

  return [
    {
      id: `tpl-botox-${Date.now()}`,
      tenantId,
      title: 'Ficha de Avaliação & Aplicação de Toxina Botulínica',
      description: 'Anamnese completa do paciente com histórico de saúde e ficha técnica do produto.',
      category: 'toxina_botulinica',
      linkedServiceIds: botoxServiceIds,
      isRequired: true,
      hasProductDataSection: true,
      active: true,
      createdAt: now,
      updatedAt: now,
      sections: [
        {
          id: 'sec-botox-paciente',
          title: 'Dados Clínicos & Anamnese do Paciente',
          description: 'Informações de saúde e contraindicações obrigatórias para procedimentos injetáveis.',
          fields: [
            { id: 'cpf', label: 'CPF do Paciente', type: 'text', placeholder: '000.000.000-00', required: true },
            { id: 'birth_date', label: 'Data de Nascimento', type: 'date', required: true },
            { id: 'medication', label: 'Utiliza alguma medicação atualmente?', type: 'boolean_with_text', required: true },
            { id: 'is_pregnant', label: 'Está grávida ou amamentando?', type: 'boolean', required: true },
            { id: 'allergies', label: 'Possui alguma alergia medicamentosa ou alimentar?', type: 'text', required: true },
            { id: 'signature_patient', label: 'Assinatura Digital (Nome Completo)', type: 'signature', required: true },
          ],
        },
      ],
    },
    {
      id: `tpl-laser-${Date.now() + 1}`,
      tenantId,
      title: 'Ficha de Avaliação & Termo - Depilação a Laser',
      description: 'Avaliação clínica, exposição solar e termo de consentimento para epilação definitiva.',
      category: 'depilacao_laser',
      linkedServiceIds: laserServiceIds,
      isRequired: true,
      hasProductDataSection: false,
      active: true,
      createdAt: now,
      updatedAt: now,
      sections: [
        {
          id: 'sec-laser-geral',
          title: 'Informações do Paciente & Triagem',
          description: 'Dados preliminares para planejamento das sessões de laser.',
          fields: [
            { id: 'cpf', label: 'CPF', type: 'text', placeholder: '000.000.000-00', required: true },
            { id: 'sun_exposure', label: 'Teve exposição solar intensa nos últimos 15 dias?', type: 'boolean', required: true },
            { id: 'skin_acids', label: 'Faz uso de ácidos ou tratamentos dermatológicos na área?', type: 'boolean_with_text', required: true },
            { id: 'signature_patient', label: 'Assinatura Digital (Nome Completo)', type: 'signature', required: true },
          ],
        },
      ],
    },
  ];
}

// ==============================================================================
// CRUD REAL DE FORMULÁRIOS NO SUPABASE (public.custom_forms)
// ==============================================================================
export async function getTenantCustomForms(tenantId: string, _services: ServiceItem[] = []): Promise<CustomForm[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('custom_forms')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar custom_forms no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar formulários.');
  }

  return (data || []).map(mapDbFormToApp);
}

export async function upsertCustomFormInSupabase(tenantId: string, form: CustomForm): Promise<CustomForm> {
  const payload = {
    tenant_id: tenantId,
    title: form.title.trim(),
    description: form.description || '',
    category: form.category || 'personalizado',
    linked_service_ids: form.linkedServiceIds || [],
    is_required: Boolean(form.isRequired),
    has_product_data_section: Boolean(form.hasProductDataSection),
    active: Boolean(form.active),
    sections: (form.sections || []) as any,
    updated_at: new Date().toISOString(),
  };

  if (isUuid(form.id)) {
    const { data, error } = await supabase
      .from('custom_forms')
      .update(payload)
      .eq('id', form.id)
      .eq('tenant_id', tenantId)
      .select()
      .single();

    if (error || !data) {
      console.error('Erro ao atualizar custom_form:', error);
      throw new Error(error?.message || 'Não foi possível atualizar o formulário no banco de dados.');
    }
    return mapDbFormToApp(data);
  }

  const { data, error } = await supabase
    .from('custom_forms')
    .insert(payload)
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao criar custom_form:', error);
    throw new Error(error?.message || 'Não foi possível criar o formulário no banco de dados.');
  }
  return mapDbFormToApp(data);
}

export async function deleteCustomFormInSupabase(tenantId: string, formId: string): Promise<void> {
  const { error } = await supabase
    .from('custom_forms')
    .delete()
    .eq('id', formId)
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Erro ao excluir custom_form:', error);
    throw new Error(error.message || 'Não foi possível excluir o formulário do banco de dados.');
  }
}

export async function saveTenantCustomForms(tenantId: string, forms: CustomForm[]): Promise<CustomForm[]> {
  const saved: CustomForm[] = [];
  for (const form of forms) {
    const item = await upsertCustomFormInSupabase(tenantId, form);
    saved.push(item);
  }
  return saved;
}

// ==============================================================================
// GESTÃO REAL DE SUBMISSÕES / PRONTUÁRIOS (public.form_submissions)
// ==============================================================================
export async function saveFormSubmission(
  submission: Omit<FormSubmission, 'id' | 'createdAt'>
): Promise<FormSubmission> {
  const { data, error } = await supabase
    .from('form_submissions')
    .insert({
      tenant_id: submission.tenantId,
      form_id: isUuid(submission.formId) ? submission.formId : null,
      form_title: submission.formTitle,
      client_id: submission.clientId || null,
      client_name: submission.clientName,
      client_phone: submission.clientPhone || null,
      client_email: submission.clientEmail || null,
      service_id: submission.serviceId || null,
      service_name: submission.serviceName || null,
      professional_name: submission.professionalName || null,
      appointment_id: submission.appointmentId || null,
      answers: (submission.answers || {}) as any,
      product_data: (submission.productData || null) as any,
      signature_accepted: Boolean(submission.signatureAccepted),
      status: submission.status || 'completo',
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Erro ao gravar form_submission no Supabase:', error);
    throw new Error(error?.message || 'Não foi possível salvar a ficha de avaliação no banco de dados.');
  }

  return mapDbSubmissionToApp(data);
}

export async function getTenantFormSubmissions(tenantId: string): Promise<FormSubmission[]> {
  if (!tenantId) return [];

  const { data, error } = await supabase
    .from('form_submissions')
    .select('*')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar form_submissions no Supabase:', error);
    throw new Error(error.message || 'Erro ao carregar prontuários.');
  }

  return (data || []).map(mapDbSubmissionToApp);
}

export async function getClientSubmissions(
  tenantId: string,
  clientIdOrPhone: string
): Promise<FormSubmission[]> {
  const all = await getTenantFormSubmissions(tenantId);
  const cleanPhone = (clientIdOrPhone || '').replace(/\D/g, '');

  return all.filter((s) => {
    if (s.clientId === clientIdOrPhone) return true;
    if (cleanPhone && s.clientPhone && s.clientPhone.replace(/\D/g, '').includes(cleanPhone)) return true;
    return false;
  });
}
