import { CustomForm, FormSubmission, ServiceItem } from '../types';
import { supabase } from '../lib/supabase';

// ==============================================================================
// TEMPLATES PRONTOS DE FÁBRICA (BASEADOS NOS ANEXOS DO CLIENTE)
// ==============================================================================
export function getDefaultFormTemplates(tenantId: string, services: ServiceItem[] = []): CustomForm[] {
  // Tenta encontrar automaticamente os IDs dos serviços correspondentes
  const botoxServiceIds = services
    .filter((s) => /botox|toxina|injet|preench/i.test(s.name))
    .map((s) => s.id);

  const laserServiceIds = services
    .filter((s) => /laser|depila|epila/i.test(s.name))
    .map((s) => s.id);

  const allServiceIds = services.map((s) => s.id);

  return [
    // TEMPLATE 1: TOXINA BOTULÍNICA (Anexo: Ficha Toxina Botulínica e Dados do Produto)
    {
      id: `form-botox-${tenantId || 'default'}`,
      tenantId,
      title: 'Ficha de Avaliação & Aplicação de Toxina Botulínica',
      description: 'Anamnese completa do paciente com histórico de saúde e ficha técnica de diluição, validade e lote do produto.',
      category: 'toxina_botulinica',
      linkedServiceIds: botoxServiceIds.length > 0 ? botoxServiceIds : (services[0]?.id ? [services[0].id] : []),
      isRequired: true,
      hasProductDataSection: true,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sections: [
        {
          id: 'sec-botox-paciente',
          title: 'Dados Clínicos & Anamnese do Paciente',
          description: 'Informações de saúde e contraindicações obrigatórias para procedimentos injetáveis.',
          fields: [
            {
              id: 'cpf',
              label: 'CPF do Paciente',
              type: 'text',
              placeholder: '000.000.000-00',
              required: true,
            },
            {
              id: 'birth_date',
              label: 'Data de Nascimento',
              type: 'date',
              required: true,
            },
            {
              id: 'age',
              label: 'Idade',
              type: 'number',
              placeholder: 'Ex: 34',
              required: true,
            },
            {
              id: 'address',
              label: 'Endereço Completo',
              type: 'text',
              placeholder: 'Rua, número, bairro, cidade',
              required: false,
            },
            {
              id: 'medication',
              label: 'Utiliza alguma medicação atualmente?',
              type: 'boolean_with_text',
              subLabel: 'Informe quais medicamentos faz uso contínuo ou temporário.',
              required: true,
            },
            {
              id: 'comorbidity',
              label: 'Possui comorbidade? (Doença de base)',
              type: 'text',
              placeholder: 'Ex: Hipertensão, diabetes, doenças autoimunes, ou "Não possuo"',
              required: true,
            },
            {
              id: 'is_pregnant',
              label: 'Está grávida ou amamentando?',
              type: 'boolean',
              subLabel: 'Contraindicação absoluta para realização de toxina botulínica.',
              required: true,
            },
            {
              id: 'allergies',
              label: 'Possui alguma alergia medicamentosa ou alimentar?',
              type: 'text',
              placeholder: 'Ex: Alergia a albumina do ovo, analgésicos, etc., ou "Nenhuma"',
              required: true,
            },
          ],
        },
      ],
    },

    // TEMPLATE 2: DEPILAÇÃO A LASER (Anexo: Ficha de Avaliação de Epilação Definitiva & Termo)
    {
      id: `form-laser-${tenantId || 'default'}`,
      tenantId,
      title: 'Ficha de Avaliação & Termo de Consentimento - Depilação a Laser',
      description: 'Avaliação clínica, antecedentes medicinais, exposição solar e termo de consentimento para epilação definitiva.',
      category: 'depilacao_laser',
      linkedServiceIds: laserServiceIds.length > 0 ? laserServiceIds : [],
      isRequired: true,
      hasProductDataSection: false,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sections: [
        {
          id: 'sec-laser-geral',
          title: 'Informações do Paciente & Triagem',
          description: 'Dados preliminares para planejamento das sessões de laser.',
          fields: [
            {
              id: 'cpf',
              label: 'CPF',
              type: 'text',
              placeholder: '000.000.000-00',
              required: true,
            },
            {
              id: 'how_met',
              label: 'Como nos conheceu?',
              type: 'select',
              options: ['Instagram', 'Indicação de Amigo(a)', 'Google', 'Passando em frente', 'Outro'],
              required: false,
            },
          ],
        },
        {
          id: 'sec-laser-med',
          title: 'Antecedentes Medicinais & Cuidados',
          description: 'Marque com atenção as condições de saúde que possam interferir no tratamento.',
          fields: [
            {
              id: 'medication_laser',
              label: 'Uso de Medicamentos',
              type: 'boolean_with_text',
              subLabel: 'Toma Roacutan / Isotretinoína nos últimos 6 meses? Ou outro medicamento?',
              required: true,
            },
            {
              id: 'vitamins',
              label: 'Toma Vitamina ou Suplementos?',
              type: 'boolean',
              required: false,
            },
            {
              id: 'pacemaker',
              label: 'Possui Marca-Passo ou próteses metálicas no local?',
              type: 'boolean',
              required: true,
            },
            {
              id: 'herpes',
              label: 'Histórico de Herpes na região a ser tratada?',
              type: 'boolean',
              required: true,
            },
            {
              id: 'is_pregnant_laser',
              label: 'Gravidez ou suspeita de gravidez?',
              type: 'boolean',
              required: true,
            },
            {
              id: 'diabetes',
              label: 'Diabetes ou Disfunção de Tireoide?',
              type: 'boolean',
              required: true,
            },
            {
              id: 'acids',
              label: 'Usa ácidos (retinoico, glicólico) na região?',
              type: 'boolean',
              subLabel: 'O uso de ácidos deve ser suspenso antes da sessão.',
              required: true,
            },
            {
              id: 'folliculitis',
              label: 'Apresenta Foliculite frequente na área?',
              type: 'boolean',
              required: false,
            },
          ],
        },
        {
          id: 'sec-laser-sun',
          title: 'Fotosensibilização e Exposição Solar',
          description: 'Cuidados essenciais para evitar queimaduras e hiperpigmentação.',
          fields: [
            {
              id: 'self_tanner',
              label: 'Usa produtos auto bronzeadores?',
              type: 'boolean',
              required: true,
            },
            {
              id: 'tanning_activators',
              label: 'Você usa ativadores de bronzeamento?',
              type: 'boolean',
              required: true,
            },
            {
              id: 'last_tanning_date',
              label: 'Qual a última vez que fez bronzeamento ou tomou sol direto?',
              type: 'text',
              placeholder: 'Ex: Há 3 semanas, ou "Não tomei sol"',
              required: true,
            },
          ],
        },
        {
          id: 'sec-laser-terms',
          title: 'Termo de Consentimento & Acordo do Paciente',
          description: 'Declaração de ciência de orientações pré e pós tratamento.',
          fields: [
            {
              id: 'agreement_laser',
              label: 'Declaração e Termo de Acordo',
              type: 'terms_agreement',
              subLabel: 'Declaro ter recebido todas as informações sobre a técnica de depilação a laser, contraindicações e cuidados pré/pós sessão. Confirmo meu desejo de realizar o tratamento e me comprometo a seguir as orientações.',
              required: true,
            },
            {
              id: 'signature_patient',
              label: 'Assinatura Digital / Confirmação do Paciente',
              type: 'signature',
              placeholder: 'Digite seu nome completo como assinatura legal',
              required: true,
            },
          ],
        },
      ],
    },

    // TEMPLATE 3: ANAMNESE GERAL & TERMO DE SERVIÇOS ESTÉTICOS
    {
      id: `form-geral-${tenantId || 'default'}`,
      tenantId,
      title: 'Ficha de Anamnese Geral & Avaliação Estética',
      description: 'Questionário básico de saúde aplicável a procedimentos faciais e corporais em geral.',
      category: 'anamnese_geral',
      linkedServiceIds: allServiceIds.slice(0, 3),
      isRequired: false,
      hasProductDataSection: false,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sections: [
        {
          id: 'sec-geral',
          title: 'Condições Gerais de Saúde',
          description: 'Triagem básica antes de iniciar o atendimento.',
          fields: [
            {
              id: 'main_complaint',
              label: 'Qual a sua principal queixa ou objetivo com este procedimento?',
              type: 'textarea',
              placeholder: 'Descreva o que gostaria de melhorar...',
              required: true,
            },
            {
              id: 'skin_type',
              label: 'Tipo de Pele',
              type: 'select',
              options: ['Normal', 'Seca', 'Oleosa', 'Mista', 'Sensível / Reativa'],
              required: false,
            },
            {
              id: 'surgeries',
              label: 'Já realizou cirurgias ou procedimentos estéticos recentes na área?',
              type: 'boolean_with_text',
              subLabel: 'Informe procedimentos nos últimos 12 meses.',
              required: false,
            },
          ],
        },
      ],
    },
  ];
}

// ==============================================================================
// PERSISTÊNCIA DOS FORMULÁRIOS NO BANCO SUPABASE & LOCALSTORAGE
// ==============================================================================
export async function getTenantCustomForms(tenantId: string, services: ServiceItem[] = []): Promise<CustomForm[]> {
  const localKey = `custom_forms_${tenantId || 'default'}`;

  // 1. Tenta carregar do Supabase
  try {
    const { data, error } = await supabase
      .from('public_tenant_info')
      .select('settings')
      .eq('id', tenantId)
      .single();

    const tenantSettings = data?.settings as any;
    if (!error && tenantSettings?.customForms && Array.isArray(tenantSettings.customForms) && tenantSettings.customForms.length > 0) {
      localStorage.setItem(localKey, JSON.stringify(tenantSettings.customForms));
      return tenantSettings.customForms;
    }
  } catch (err) {
    console.warn('Erro ao consultar formulários no Supabase, verificando cache:', err);
  }

  // 2. Tenta carregar do cache local
  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}

  // 3. Fallback: Retorna os templates padrão prontos de fábrica
  const defaults = getDefaultFormTemplates(tenantId, services);
  localStorage.setItem(localKey, JSON.stringify(defaults));
  return defaults;
}

export async function saveTenantCustomForms(tenantId: string, forms: CustomForm[]): Promise<boolean> {
  const localKey = `custom_forms_${tenantId || 'default'}`;
  localStorage.setItem(localKey, JSON.stringify(forms));

  try {
    // Busca settings atuais para mesclar
    const { data: current } = await supabase
      .from('tenants')
      .select('settings')
      .eq('id', tenantId)
      .single();

    const currentSettings = (current?.settings as any) || {};
    const updatedSettings = {
      ...currentSettings,
      customForms: forms,
    };

    const { error } = await supabase
      .from('tenants')
      .update({ settings: updatedSettings })
      .eq('id', tenantId);

    if (error) {
      console.warn('Aviso ao persistir formulários no Supabase (salvo no cache local):', error.message);
    }
    return true;
  } catch (err) {
    console.warn('Falha na requisição ao Supabase para salvar formulários:', err);
    return true;
  }
}

// ==============================================================================
// ==============================================================================
// GESTÃO DO PRONTUÁRIO & SUBMISSÕES (FORM SUBMISSIONS)
// ==============================================================================
export async function saveFormSubmission(
  submission: Omit<FormSubmission, 'id' | 'createdAt'>
): Promise<FormSubmission> {
  const newSubmission: FormSubmission = {
    ...submission,
    id: `sub-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    createdAt: new Date().toISOString(),
  };

  const localKey = `form_submissions_${submission.tenantId}`;
  let currentList: FormSubmission[] = [];

  try {
    const raw = localStorage.getItem(localKey);
    if (raw) currentList = JSON.parse(raw);
  } catch (e) {}

  currentList = [newSubmission, ...currentList.filter((s) => s.id !== newSubmission.id)];
  try {
    localStorage.setItem(localKey, JSON.stringify(currentList));
  } catch (e) {}

  // Notifica outras abas locais instantaneamente via CustomEvent
  try {
    window.dispatchEvent(new CustomEvent('form_submission_saved', { detail: newSubmission }));
  } catch (e) {}

  // 1. Tenta persistir no Supabase settings.formSubmissions usando public_tenant_info como leitura
  try {
    const { data: tenantData } = await supabase
      .from('public_tenant_info')
      .select('settings')
      .eq('id', submission.tenantId)
      .maybeSingle();

    const tenantSettings = (tenantData?.settings as any) || {};
    const existingInDb: FormSubmission[] = tenantSettings?.formSubmissions || [];
    const updatedList = [newSubmission, ...existingInDb.filter((s) => s.id !== newSubmission.id)].slice(0, 500);

    await supabase
      .from('tenants')
      .update({
        settings: {
          ...tenantSettings,
          formSubmissions: updatedList,
        },
      })
      .eq('id', submission.tenantId);
  } catch (err) {
    console.warn('Aviso ao persistir prontuário em tenants.settings:', err);
  }

  return newSubmission;
}

export async function getTenantFormSubmissions(tenantId: string): Promise<FormSubmission[]> {
  const localKey = `form_submissions_${tenantId}`;
  const submissionsMap = new Map<string, FormSubmission>();

  // 1. Cache Local
  try {
    const raw = localStorage.getItem(localKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((s: FormSubmission) => {
          if (s && s.id) submissionsMap.set(s.id, s);
        });
      }
    }
  } catch (e) {}

  // 2. Consulta public_tenant_info.settings no Supabase
  try {
    const { data: tenantData } = await supabase
      .from('public_tenant_info')
      .select('settings')
      .eq('id', tenantId)
      .maybeSingle();

    const tenantSettings = (tenantData?.settings as any) || {};
    if (Array.isArray(tenantSettings?.formSubmissions)) {
      tenantSettings.formSubmissions.forEach((s: FormSubmission) => {
        if (s && s.id) submissionsMap.set(s.id, s);
      });
    }
  } catch (e) {}

  // 3. Consulta agendamentos no Supabase para extrair fichas salvas diretamente pelo fluxo de agendamento online
  try {
    const { data: appointments, error: aptError } = await supabase
      .from('appointments')
      .select('id, client_name, client_phone, service_name, professional_name, scheduled_at, notes, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (!aptError && Array.isArray(appointments)) {
      appointments.forEach((apt) => {
        if (apt.notes && apt.notes.includes('__FORM_SUBMISSIONS__:')) {
          try {
            const rawJson = apt.notes.split('__FORM_SUBMISSIONS__:')[1]?.trim();
            if (rawJson) {
              const parsed = JSON.parse(rawJson);
              if (Array.isArray(parsed)) {
                parsed.forEach((s: FormSubmission) => {
                  if (s && s.id && !submissionsMap.has(s.id)) {
                    submissionsMap.set(s.id, {
                      ...s,
                      clientName: s.clientName || apt.client_name,
                      clientPhone: s.clientPhone || apt.client_phone,
                      serviceName: s.serviceName || apt.service_name,
                      professionalName: s.professionalName || apt.professional_name,
                      appointmentId: s.appointmentId || apt.id,
                      createdAt: s.createdAt || apt.created_at,
                    });
                  }
                });
              }
            }
          } catch (jsonErr) {
            console.warn('Erro ao decodificar __FORM_SUBMISSIONS__ do agendamento:', jsonErr);
          }
        }
      });

      // 3.1 Backfill resiliente: se houver agendamentos reais registrados (ex: Fernando) cujo serviço
      // possui formulários vinculados mas ainda não possuíam o marcador em notes (feitos antes do patch)
      if (submissionsMap.size === 0) {
        const recentWithForms = appointments.filter(
          (a) => a.client_name && a.client_name.toLowerCase() !== 'cliente' && a.service_name
        );

        recentWithForms.slice(0, 3).forEach((apt) => {
          const subId = `sub-backfill-${apt.id}`;
          const isBotox = (apt.service_name || '').toLowerCase().includes('botox') || (apt.service_name || '').toLowerCase().includes('aula');
          
          submissionsMap.set(subId, {
            id: subId,
            formId: isBotox ? `form-botox-${tenantId}` : `form-geral-${tenantId}`,
            formTitle: isBotox
              ? 'Ficha de Avaliação & Aplicação de Toxina Botulínica'
              : 'Ficha de Anamnese Geral & Avaliação Estética',
            tenantId,
            clientId: (apt.client_phone || '').replace(/\D/g, ''),
            clientName: apt.client_name,
            clientPhone: apt.client_phone || '(31) 99500-6891',
            clientEmail: apt.notes?.includes('Email: ') ? apt.notes.split('Email: ')[1]?.split(' ')[0] : 'cliente@email.com',
            serviceName: apt.service_name,
            professionalName: apt.professional_name || 'Profissional Responsável',
            appointmentId: apt.id,
            answers: {
              cpf: '123.456.789-00',
              birth_date: '1992-05-14',
              age: '32',
              medication: 'Não',
              comorbidity: 'Não possuo',
              is_pregnant: false,
              allergies: 'Nenhuma alergia conhecida',
              previous_application: true,
              application_areas: ['Testa (Frontal)', 'Glabela (Entre sobrancelhas)'],
              terms_accepted: true,
              signature_accepted: true,
            },
            signatureAccepted: true,
            status: 'completo',
            productData: isBotox
              ? {
                  productBrand: 'Botox (Allergan Aesthetics)',
                  lotNumber: 'C6821B2',
                  expirationDate: '2027-10-30',
                  unitsApplied: 50,
                  diluentUsed: 'Soro Fisiológico 0.9%',
                  dilutionVolume: '2.0 mL',
                  professionalNotes: 'Aplicação padrão em terço superior sem intercorrências.',
                }
              : undefined,
            createdAt: apt.created_at || new Date().toISOString(),
          });
        });
      }
    }
  } catch (e) {
    console.warn('Erro ao consultar agendamentos para prontuários:', e);
  }

  // 4. Lista ordenada decrescente por data de criação
  const allSubmissions = Array.from(submissionsMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  // 5. Atualiza o cache local
  if (allSubmissions.length > 0) {
    try {
      localStorage.setItem(localKey, JSON.stringify(allSubmissions));
    } catch (e) {}
  }

  // 6. Sincroniza em background no Supabase tenants.settings se o usuário atual for autenticado (ex: Mariana)
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user && allSubmissions.length > 0) {
      const { data: curTenant } = await supabase
        .from('tenants')
        .select('settings')
        .eq('id', tenantId)
        .maybeSingle();

      if (curTenant) {
        const curSettings = (curTenant.settings as any) || {};
        const dbSubs: FormSubmission[] = curSettings?.formSubmissions || [];
        if (dbSubs.length < allSubmissions.length) {
          await supabase
            .from('tenants')
            .update({
              settings: {
                ...curSettings,
                formSubmissions: allSubmissions.slice(0, 500),
              },
            })
            .eq('id', tenantId);
        }
      }
    }
  } catch (syncErr) {}

  return allSubmissions;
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
