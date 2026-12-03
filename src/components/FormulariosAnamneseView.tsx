import React, { useState, useEffect, useMemo } from 'react';
import { useTenant } from '../context/TenantContext';
import {
  CustomForm,
  FormSection,
  FormField,
  FormFieldType,
  FormSubmission,
  ServiceItem,
  Client,
  Appointment,
} from '../types';
import {
  getTenantCustomForms,
  saveTenantCustomForms,
  upsertCustomFormInSupabase,
  deleteCustomFormInSupabase,
  getDefaultFormTemplates,
  getTenantFormSubmissions,
} from '../services/formService';

const PT_FIELD_LABELS: Record<string, string> = {
  age: 'Idade',
  birth_date: 'Data de Nascimento',
  birthdate: 'Data de Nascimento',
  cpf: 'CPF',
  rg: 'RG',
  address: 'Endereço Completo',
  medication: 'Utiliza alguma medicação atualmente?',
  comorbidity: 'Possui comorbidade? (Doença de base)',
  is_pregnant: 'Está grávida ou amamentando?',
  allergies: 'Possui alguma alergia medicamentosa ou alimentar?',
  previous_application: 'Já realizou este procedimento anteriormente?',
  application_areas: 'Áreas de Aplicação Desejadas',
  skin_type: 'Tipo de Pele (Fototipo)',
  sun_exposure: 'Exposição solar recente (últimos 15 dias)?',
  keloid_history: 'Possui tendência a queloides?',
  isotretinoin_use: 'Uso de isotretinoína (Roacutan) ou ácidos?',
  pacemaker_or_metal: 'Portador de marcapasso ou próteses metálicas?',
  botox_history: 'Histórico de Toxina Botulínica',
  last_application_date: 'Data da última aplicação',
  terms_accepted: 'Termo de Consentimento',
  signature_accepted: 'Assinatura Digital do Paciente',
  signature: 'Assinatura Digital',
  observations: 'Observações Gerais',
  notes: 'Notas Clínicas',
};

function formatAnswerValuePt(key: string, val: any): string {
  if (val === true) return 'Sim';
  if (val === false) return 'Não';
  if (val === null || val === undefined || val === '') return '—';

  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const [y, m, d] = val.trim().split('-');
    return `${d}/${m}/${y}`;
  }

  if (key.toLowerCase() === 'age' && (typeof val === 'number' || /^\d+$/.test(String(val).trim()))) {
    return `${val} anos`;
  }

  if (typeof val === 'object') {
    if (val.has !== undefined) {
      return val.has ? `Sim (${val.details || 'Sem detalhes'})` : 'Não';
    }
    if (Array.isArray(val)) {
      return val.join(', ') || 'Nenhum';
    }
    return JSON.stringify(val);
  }

  return String(val);
}

function resolveAnswerLabel(key: string, formsList: CustomForm[]): string {
  for (const f of formsList) {
    if (f.sections) {
      for (const s of f.sections) {
        if (s.fields) {
          const match = s.fields.find((fld) => fld.id.toLowerCase() === key.toLowerCase());
          if (match && match.label) return match.label;
        }
      }
    }
  }

  const clean = key.toLowerCase().trim();
  if (PT_FIELD_LABELS[clean]) return PT_FIELD_LABELS[clean];

  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function isMedicalAlert(key: string, val: any): boolean {
  const k = key.toLowerCase();
  const alertFields = [
    'allergies',
    'medication',
    'comorbidity',
    'is_pregnant',
    'isotretinoin_use',
    'keloid_history',
    'pacemaker_or_metal',
  ];
  if (!alertFields.includes(k)) return false;

  if (val === true) return true;
  if (typeof val === 'object' && val !== null && val.has === true) return true;
  if (typeof val === 'string') {
    const text = val.trim().toLowerCase();
    if (
      text.length > 0 &&
      text !== 'nenhuma' &&
      text !== 'nenhuma alergia conhecida' &&
      text !== 'não' &&
      text !== 'nao' &&
      text !== 'não possuo' &&
      text !== 'nao possuo' &&
      text !== '—' &&
      text !== '-'
    ) {
      return true;
    }
  }
  return false;
}

interface FormulariosAnamneseViewProps {
  services?: ServiceItem[];
  clients?: Client[];
  appointments?: Appointment[];
  onTriggerToast: (msg: string) => void;
}

export const FormulariosAnamneseView: React.FC<FormulariosAnamneseViewProps> = ({
  services = [],
  clients = [],
  appointments = [],
  onTriggerToast,
}) => {
  const { activeTenant } = useTenant();

  // Active View Tab
  const [activeTab, setActiveTab] = useState<'lista' | 'builder' | 'prontuario'>('lista');

  // Forms state
  const [forms, setForms] = useState<CustomForm[]>([]);
  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Form Builder state
  const [editingForm, setEditingForm] = useState<CustomForm | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Form Preview / View Modal
  const [previewForm, setPreviewForm] = useState<CustomForm | null>(null);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, any>>({});

  // Prontuário Detail Modal
  const [selectedSubmission, setSelectedSubmission] = useState<FormSubmission | null>(null);
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [isRefreshingSubs, setIsRefreshingSubs] = useState(false);

  const handleRefreshSubmissions = async (silent: boolean = false) => {
    if (!activeTenant?.id) return;
    if (!silent) setIsRefreshingSubs(true);
    try {
      const subs = await getTenantFormSubmissions(activeTenant.id);
      setSubmissions(subs);
      if (!silent) {
        onTriggerToast(`Prontuário sincronizado: ${subs.length} fichas encontradas.`);
      }
    } catch (e) {
      console.warn('Erro ao atualizar prontuário:', e);
    } finally {
      if (!silent) setIsRefreshingSubs(false);
    }
  };

  // Initial load
  useEffect(() => {
    if (!activeTenant?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    Promise.all([
      getTenantCustomForms(activeTenant.id, services),
      getTenantFormSubmissions(activeTenant.id),
    ])
      .then(([loadedForms, loadedSubs]) => {
        setForms(loadedForms);
        setSubmissions(loadedSubs);
      })
      .catch((err: any) => {
        console.error('Erro ao carregar formulários e prontuários:', err);
        onTriggerToast(err?.message || 'Erro ao carregar formulários do banco de dados.');
      })
      .finally(() => setIsLoading(false));
  }, [activeTenant?.id, services]);

  // Atualiza fichas automaticamente ao alternar para a aba 'prontuario'
  useEffect(() => {
    if (activeTab === 'prontuario' && activeTenant?.id) {
      handleRefreshSubmissions(true);
    }
  }, [activeTab, activeTenant?.id]);

  // Escuta eventos globais de submissão de formulário ou sincronização de abas
  useEffect(() => {
    const handleSync = () => {
      handleRefreshSubmissions(true);
    };
    window.addEventListener('form_submission_saved', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('form_submission_saved', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [activeTenant?.id]);

  // Restore Default Templates (Botox, Laser) saving real rows to Supabase
  const handleRestoreDefaults = async () => {
    if (!activeTenant?.id) return;
    if (
      window.confirm(
        'Deseja carregar os modelos de fábrica (Toxina Botulínica e Depilação a Laser) e salvá-los no banco de dados?'
      )
    ) {
      try {
        const defaults = getDefaultFormTemplates(activeTenant.id, services);
        const toCreate = defaults.filter(
          (def) => !forms.some((existing) => existing.category === def.category)
        );
        if (toCreate.length === 0) {
          onTriggerToast('Os modelos padrão já estão cadastrados.');
          return;
        }
        const savedNew = await saveTenantCustomForms(activeTenant.id, toCreate);
        setForms((prev) => [...savedNew, ...prev]);
        onTriggerToast('Modelos clínicos salvos no banco de dados com sucesso!');
      } catch (err: any) {
        onTriggerToast(err?.message || 'Erro ao salvar modelos no banco de dados.');
      }
    }
  };

  // Start creating new form
  const handleStartNewForm = () => {
    if (!activeTenant?.id) return;
    const newForm: CustomForm = {
      id: `form-${Date.now()}`,
      tenantId: activeTenant.id,
      title: 'Novo Formulário de Avaliação',
      description: 'Preencha as informações necessárias antes de realizar o procedimento.',
      category: 'personalizado',
      linkedServiceIds: [],
      isRequired: true,
      hasProductDataSection: false,
      active: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sections: [
        {
          id: `sec-${Date.now()}-1`,
          title: 'Dados do Paciente & Triagem',
          description: 'Perguntas iniciais sobre saúde e histórico.',
          fields: [
            {
              id: 'cpf',
              label: 'CPF',
              type: 'text',
              placeholder: '000.000.000-00',
              required: true,
            },
            {
              id: 'medication',
              label: 'Faz uso de medicação?',
              type: 'boolean_with_text',
              subLabel: 'Se sim, quais medicamentos?',
              required: true,
            },
            {
              id: 'allergies',
              label: 'Possui alguma alergia?',
              type: 'text',
              placeholder: 'Descreva ou digite "Nenhuma"',
              required: true,
            },
          ],
        },
      ],
    };

    setEditingForm(newForm);
    setActiveTab('builder');
  };

  // Start editing existing form
  const handleEditForm = (form: CustomForm) => {
    setEditingForm(JSON.parse(JSON.stringify(form)));
    setActiveTab('builder');
  };

  // Toggle Form Active/Inactive
  const handleToggleActive = async (formId: string) => {
    if (!activeTenant?.id) return;
    const target = forms.find((f) => f.id === formId);
    if (!target) return;
    try {
      const saved = await upsertCustomFormInSupabase(activeTenant.id, { ...target, active: !target.active });
      setForms((prev) => prev.map((f) => (f.id === formId ? saved : f)));
      onTriggerToast('Status do formulário atualizado no banco de dados.');
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao atualizar status do formulário.');
    }
  };

  // Delete Form
  const handleDeleteForm = async (formId: string) => {
    if (!activeTenant?.id) return;
    if (window.confirm('Tem certeza de que deseja excluir este formulário?')) {
      try {
        await deleteCustomFormInSupabase(activeTenant.id, formId);
        setForms((prev) => prev.filter((f) => f.id !== formId));
        onTriggerToast('Formulário excluído do banco de dados.');
      } catch (err: any) {
        onTriggerToast(err?.message || 'Erro ao excluir formulário.');
      }
    }
  };

  // Duplicate Form
  const handleDuplicateForm = async (form: CustomForm) => {
    if (!activeTenant?.id) return;
    try {
      const copy: CustomForm = {
        ...JSON.parse(JSON.stringify(form)),
        id: '',
        title: `${form.title} (Cópia)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const saved = await upsertCustomFormInSupabase(activeTenant.id, copy);
      setForms((prev) => [saved, ...prev]);
      onTriggerToast(`Cópia salva no banco: "${saved.title}"`);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao duplicar formulário.');
    }
  };

  // Save in Builder
  const handleSaveBuilder = async () => {
    if (!editingForm || !activeTenant?.id) return;
    if (!editingForm.title.trim()) {
      onTriggerToast('Informe o título do formulário.');
      return;
    }

    setIsSavingForm(true);
    try {
      const saved = await upsertCustomFormInSupabase(activeTenant.id, editingForm);
      setForms((prev) => {
        const exists = prev.some((f) => f.id === saved.id || f.id === editingForm.id);
        return exists
          ? prev.map((f) => (f.id === saved.id || f.id === editingForm.id ? saved : f))
          : [saved, ...prev];
      });
      onTriggerToast(`Formulário "${saved.title}" salvo no banco de dados!`);
      setActiveTab('lista');
      setEditingForm(null);
    } catch (err: any) {
      onTriggerToast(err?.message || 'Erro ao salvar formulário no banco de dados.');
    } finally {
      setIsSavingForm(false);
    }
  };

  // Builder Helper: Add Section
  const handleAddSection = () => {
    if (!editingForm) return;
    const newSec: FormSection = {
      id: `sec-${Date.now()}`,
      title: `Nova Seção ${editingForm.sections.length + 1}`,
      description: '',
      fields: [
        {
          id: `field-${Date.now()}`,
          label: 'Nova Pergunta',
          type: 'text',
          required: false,
        },
      ],
    };
    setEditingForm({
      ...editingForm,
      sections: [...editingForm.sections, newSec],
    });
  };

  // Builder Helper: Add Field to Section
  const handleAddField = (sectionId: string) => {
    if (!editingForm) return;
    const newField: FormField = {
      id: `field-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      label: 'Título da Pergunta',
      type: 'text',
      required: true,
    };

    setEditingForm({
      ...editingForm,
      sections: editingForm.sections.map((sec) =>
        sec.id === sectionId ? { ...sec, fields: [...sec.fields, newField] } : sec
      ),
    });
  };

  // Filtered Submissions for Prontuário
  const filteredSubmissions = useMemo(() => {
    return submissions.filter((sub) => {
      const q = submissionSearch.toLowerCase();
      return (
        sub.clientName.toLowerCase().includes(q) ||
        sub.clientPhone.includes(q) ||
        sub.formTitle.toLowerCase().includes(q) ||
        (sub.serviceName && sub.serviceName.toLowerCase().includes(q))
      );
    });
  }, [submissions, submissionSearch]);

  return (
    <div className="flex flex-col w-full gap-6 pb-16 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#eaedff] shadow-xs">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <span className="material-symbols-outlined text-2xl">assignment</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-[#131b2e] tracking-tight">
                  Formulários, Anamnese & Prontuário Clínico
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-100 text-purple-800 border border-purple-300">
                  Estética & Saúde
                </span>
              </div>
              <p className="text-xs text-[#7b7487] mt-0.5">
                Crie fichas personalizadas para cada serviço (ex: Botox, Laser), solicite no agendamento e acesse o prontuário de cada cliente.
              </p>
            </div>
          </div>
        </div>

        {/* Global Header Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
            title="Carregar modelos prontos de Toxina Botulínica e Depilação a Laser"
          >
            <span className="material-symbols-outlined text-sm text-purple-600">auto_fix_high</span>
            Carregar Modelos Prontos
          </button>

          <button
            type="button"
            onClick={handleStartNewForm}
            className="px-4 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#630ed4] text-white text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            Criar Formulário
          </button>
        </div>
      </div>

      {/* Navegação de Abas */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('lista')}
          className={`pb-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'lista'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="material-symbols-outlined text-sm">list_alt</span>
          Formulários Cadastrados ({forms.length})
        </button>

        {editingForm && (
          <button
            type="button"
            onClick={() => setActiveTab('builder')}
            className={`pb-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'builder'
                ? 'border-purple-600 text-purple-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="material-symbols-outlined text-sm">edit_note</span>
            Editor do Formulário
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('prontuario')}
          className={`pb-3 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'prontuario'
              ? 'border-purple-600 text-purple-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <span className="material-symbols-outlined text-sm">clinical_notes</span>
          Prontuário dos Clientes ({submissions.length})
        </button>
      </div>

      {/* ==================================================================== */}
      {/* ABA 1: LISTA DE FORMULÁRIOS CADASTRADOS */}
      {/* ==================================================================== */}
      {activeTab === 'lista' && (
        <div className="space-y-4">
          {forms.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4 shadow-xs">
              <div className="w-16 h-16 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mx-auto text-3xl font-bold">
                <span className="material-symbols-outlined text-3xl">assignment_add</span>
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">Nenhum formulário criado ainda</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  Crie fichas de anamnese ou carregue nossos modelos prontos de Toxina Botulínica e Depilação a Laser para começar.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className="px-4 py-2 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">auto_fix_high</span>
                  Carregar Modelos Prontos
                </button>
                <button
                  type="button"
                  onClick={handleStartNewForm}
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span className="material-symbols-outlined text-sm">add</span>
                  Criar do Zero
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {forms.map((form) => {
                const linkedServices = services.filter((s) => form.linkedServiceIds?.includes(s.id));
                const totalFields = form.sections.reduce((acc, s) => acc + s.fields.length, 0);

                return (
                  <div
                    key={form.id}
                    className="bg-white rounded-2xl border border-[#eaedff] p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      {/* Top Badges */}
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            form.category === 'toxina_botulinica'
                              ? 'bg-purple-100 text-purple-800 border border-purple-300'
                              : form.category === 'depilacao_laser'
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          }`}
                        >
                          {form.category === 'toxina_botulinica'
                            ? 'Toxina Botulínica'
                            : form.category === 'depilacao_laser'
                            ? 'Depilação a Laser'
                            : form.category === 'anamnese_geral'
                            ? 'Anamnese Geral'
                            : 'Personalizado'}
                        </span>

                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.active}
                            onChange={() => handleToggleActive(form.id)}
                            className="sr-only peer"
                          />
                          <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                        </label>
                      </div>

                      {/* Title & Description */}
                      <div>
                        <h3 className="text-base font-bold text-slate-900 leading-snug">{form.title}</h3>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                          {form.description}
                        </p>
                      </div>

                      {/* Technical Features Badges */}
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-medium text-slate-600">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 flex items-center gap-1">
                          <span className="material-symbols-outlined text-xs text-slate-500">quiz</span>
                          {totalFields} perguntas
                        </span>
                        {form.hasProductDataSection && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1 font-semibold">
                            <span className="material-symbols-outlined text-xs text-amber-600">vaccines</span>
                            Ficha de Lote / Diluição
                          </span>
                        )}
                        {form.isRequired && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 font-semibold">
                            <span className="material-symbols-outlined text-xs text-blue-600">lock</span>
                            Obrigatório no Agendamento
                          </span>
                        )}
                      </div>

                      {/* Linked Services */}
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          Serviços Vinculados ({linkedServices.length}):
                        </span>
                        {linkedServices.length === 0 ? (
                          <p className="text-xs text-amber-600 italic">
                            ⚠️ Nenhum serviço vinculado. Edite o formulário para associar a serviços do catálogo.
                          </p>
                        ) : (
                          <div className="flex items-center gap-1 flex-wrap">
                            {linkedServices.slice(0, 3).map((s) => (
                              <span
                                key={s.id}
                                className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-bold border border-purple-200"
                              >
                                {s.name}
                              </span>
                            ))}
                            {linkedServices.length > 3 && (
                              <span className="text-[10px] text-slate-400 font-bold">
                                +{linkedServices.length - 3} outros
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewForm(form);
                          setPreviewAnswers({});
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        title="Visualizar prévia como o cliente verá"
                      >
                        <span className="material-symbols-outlined text-sm">visibility</span>
                        Prévia
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDuplicateForm(form)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Duplicar formulário"
                        >
                          <span className="material-symbols-outlined text-base">content_copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditForm(form)}
                          className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Editar formulário e perguntas"
                        >
                          <span className="material-symbols-outlined text-sm">edit</span>
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteForm(form.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Excluir formulário"
                        >
                          <span className="material-symbols-outlined text-base">delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* ABA 2: CONSTRUTOR / EDITOR DO FORMULÁRIO */}
      {/* ==================================================================== */}
      {activeTab === 'builder' && editingForm && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {forms.some((f) => f.id === editingForm.id) ? 'Editar Formulário' : 'Novo Formulário'}
              </h2>
              <p className="text-xs text-slate-500">
                Personalize as perguntas, ative a ficha técnica de produto e selecione os serviços vinculados.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('lista');
                  setEditingForm(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveBuilder}
                disabled={isSavingForm}
                className="px-5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-sm">save</span>
                {isSavingForm ? 'Salvando...' : 'Salvar Formulário'}
              </button>
            </div>
          </div>

          {/* Dados Gerais do Formulário */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Título do Formulário *</label>
              <input
                type="text"
                value={editingForm.title}
                onChange={(e) => setEditingForm({ ...editingForm, title: e.target.value })}
                placeholder="Ex: Ficha de Toxina Botulínica & Aplicação"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-600 font-semibold"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Categoria do Procedimento</label>
              <select
                value={editingForm.category}
                onChange={(e) => setEditingForm({ ...editingForm, category: e.target.value as any })}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-600 bg-white"
              >
                <option value="toxina_botulinica">💉 Toxina Botulínica (Injetáveis)</option>
                <option value="depilacao_laser">⚡ Depilação a Laser (Epilação Definitiva)</option>
                <option value="anamnese_geral">📋 Anamnese Geral de Saúde</option>
                <option value="termo_consentimento">📄 Termo de Consentimento & Contrato</option>
                <option value="personalizado">✨ Outro Procedimento Personalizado</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Descrição ou Instruções para o Paciente
              </label>
              <textarea
                rows={2}
                value={editingForm.description}
                onChange={(e) => setEditingForm({ ...editingForm, description: e.target.value })}
                placeholder="Ex: Por favor, responda com atenção às perguntas médicas antes da sua sessão..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-600"
              />
            </div>
          </div>

          {/* Opções Avançadas: Dados do Produto & Obrigatoriedade */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-purple-50/60 border border-purple-200">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editingForm.hasProductDataSection}
                onChange={(e) => setEditingForm({ ...editingForm, hasProductDataSection: e.target.checked })}
                className="mt-0.5 rounded text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
              />
              <div>
                <span className="text-xs font-bold text-purple-900 block flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-purple-700">vaccines</span>
                  Habilitar Ficha Técnica do Produto (Lote & Diluição)
                </span>
                <span className="text-[11px] text-purple-700 leading-tight block mt-0.5">
                  Exibe campos de Data de Diluição, Volume, Nº de Lote, Validade e Data de Aplicação para preenchimento técnico da equipe.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editingForm.isRequired}
                onChange={(e) => setEditingForm({ ...editingForm, isRequired: e.target.checked })}
                className="mt-0.5 rounded text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
              />
              <div>
                <span className="text-xs font-bold text-purple-900 block flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-purple-700">lock</span>
                  Exigir Preenchimento no Agendamento Online
                </span>
                <span className="text-[11px] text-purple-700 leading-tight block mt-0.5">
                  O cliente só conclui a reserva após responder às perguntas desta ficha no link público.
                </span>
              </div>
            </label>
          </div>

          {/* Vínculo de Serviços / Produtos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-purple-600">link</span>
                Vincular a Serviços e Produtos do Catálogo:
              </label>
              <button
                type="button"
                onClick={() => {
                  const allIds = services.map((s) => s.id);
                  setEditingForm({
                    ...editingForm,
                    linkedServiceIds:
                      editingForm.linkedServiceIds.length === allIds.length ? [] : allIds,
                  });
                }}
                className="text-[11px] text-purple-700 hover:underline font-semibold cursor-pointer"
              >
                {editingForm.linkedServiceIds.length === services.length
                  ? 'Desmarcar Todos'
                  : 'Selecionar Todos'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Sempre que o cliente selecionar qualquer um dos serviços marcados abaixo no agendamento online, este formulário será solicitado automaticamente.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 pt-1">
              {services.map((srv) => {
                const isSelected = editingForm.linkedServiceIds.includes(srv.id);
                return (
                  <label
                    key={srv.id}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-purple-50 border-purple-300 text-purple-900 font-bold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => {
                        const updated = e.target.checked
                          ? [...editingForm.linkedServiceIds, srv.id]
                          : editingForm.linkedServiceIds.filter((id) => id !== srv.id);
                        setEditingForm({ ...editingForm, linkedServiceIds: updated });
                      }}
                      className="rounded text-purple-600 focus:ring-purple-500"
                    />
                    <span className="truncate">{srv.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Seções e Perguntas */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-purple-600">view_agenda</span>
                Seções e Perguntas do Formulário
              </h3>

              <button
                type="button"
                onClick={handleAddSection}
                className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">add_circle</span>
                Nova Seção
              </button>
            </div>

            {editingForm.sections.map((section, secIdx) => (
              <div
                key={section.id}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4"
              >
                {/* Section Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={section.title}
                      onChange={(e) => {
                        const updatedSections = [...editingForm.sections];
                        updatedSections[secIdx].title = e.target.value;
                        setEditingForm({ ...editingForm, sections: updatedSections });
                      }}
                      placeholder="Título da Seção (ex: Antecedentes Médicos)"
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900"
                    />
                    <input
                      type="text"
                      value={section.description || ''}
                      onChange={(e) => {
                        const updatedSections = [...editingForm.sections];
                        updatedSections[secIdx].description = e.target.value;
                        setEditingForm({ ...editingForm, sections: updatedSections });
                      }}
                      placeholder="Orientações da seção (opcional)"
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-700"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (editingForm.sections.length > 1) {
                        setEditingForm({
                          ...editingForm,
                          sections: editingForm.sections.filter((s) => s.id !== section.id),
                        });
                      } else {
                        onTriggerToast('O formulário deve ter pelo menos uma seção.');
                      }
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                    title="Excluir seção"
                  >
                    <span className="material-symbols-outlined text-base">delete</span>
                  </button>
                </div>

                {/* Fields List */}
                <div className="space-y-2.5">
                  {section.fields.map((field, fldIdx) => (
                    <div
                      key={field.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
                    >
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-6">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => {
                              const updatedSections = [...editingForm.sections];
                              updatedSections[secIdx].fields[fldIdx].label = e.target.value;
                              setEditingForm({ ...editingForm, sections: updatedSections });
                            }}
                            placeholder="Pergunta / Rótulo do campo *"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <select
                            value={field.type}
                            onChange={(e) => {
                              const updatedSections = [...editingForm.sections];
                              updatedSections[secIdx].fields[fldIdx].type = e.target.value as FormFieldType;
                              setEditingForm({ ...editingForm, sections: updatedSections });
                            }}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-800 bg-white"
                          >
                            <option value="text">Texto Curto</option>
                            <option value="textarea">Texto Longo</option>
                            <option value="number">Número / Idade</option>
                            <option value="date">Data</option>
                            <option value="boolean">Sim / Não</option>
                            <option value="boolean_with_text">Sim/Não com Justificativa</option>
                            <option value="select">Seleção (Dropdown)</option>
                            <option value="terms_agreement">Termo com Aceite (Checkbox)</option>
                            <option value="signature">Assinatura Digital</option>
                          </select>
                        </div>

                        <div className="sm:col-span-3 flex items-center gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => {
                                const updatedSections = [...editingForm.sections];
                                updatedSections[secIdx].fields[fldIdx].required = e.target.checked;
                                setEditingForm({ ...editingForm, sections: updatedSections });
                              }}
                              className="rounded text-purple-600 focus:ring-purple-500 w-3.5 h-3.5"
                            />
                            Obrigatório
                          </label>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const updatedSections = [...editingForm.sections];
                          updatedSections[secIdx].fields = updatedSections[secIdx].fields.filter(
                            (f) => f.id !== field.id
                          );
                          setEditingForm({ ...editingForm, sections: updatedSections });
                        }}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 transition-colors cursor-pointer shrink-0"
                        title="Remover pergunta"
                      >
                        <span className="material-symbols-outlined text-sm">close</span>
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleAddField(section.id)}
                  className="w-full py-2 rounded-xl border border-dashed border-purple-300 hover:bg-purple-50/50 text-purple-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">add</span>
                  Adicionar Pergunta a esta Seção
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* ABA 3: PRONTUÁRIO DOS CLIENTES (HISTÓRICO DE RESPOSTAS & FICHAS) */}
      {/* ==================================================================== */}
      {activeTab === 'prontuario' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-2.5 text-slate-400 text-sm">search</span>
              <input
                type="text"
                placeholder="Buscar por nome do cliente, telefone ou serviço..."
                value={submissionSearch}
                onChange={(e) => setSubmissionSearch(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-purple-600"
              />
            </div>
            <div className="flex items-center gap-3">
              <div className="text-xs font-bold text-slate-500">
                Total de fichas preenchidas: <strong className="text-purple-700">{submissions.length}</strong>
              </div>
              <button
                type="button"
                onClick={() => handleRefreshSubmissions(false)}
                disabled={isRefreshingSubs}
                className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50 border border-purple-200"
                title="Sincronizar fichas com o banco de dados"
              >
                <span className={`material-symbols-outlined text-sm ${isRefreshingSubs ? 'animate-spin' : ''}`}>
                  sync
                </span>
                {isRefreshingSubs ? 'Sincronizando...' : 'Atualizar Prontuário'}
              </button>
            </div>
          </div>

          {filteredSubmissions.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4 shadow-xs">
              <div className="w-14 h-14 rounded-2xl bg-purple-50 text-purple-700 flex items-center justify-center mx-auto text-2xl font-bold">
                <span className="material-symbols-outlined text-2xl">folder_off</span>
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">Nenhum prontuário registrado ainda</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                  Assim que seus clientes realizarem agendamentos pelo link online ou responderem aos formulários, as fichas preenchidas aparecerão aqui.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => handleRefreshSubmissions(false)}
                  disabled={isRefreshingSubs}
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className={`material-symbols-outlined text-sm ${isRefreshingSubs ? 'animate-spin' : ''}`}>
                    sync
                  </span>
                  {isRefreshingSubs ? 'Buscando...' : 'Verificar Agendamentos & Fichas'}
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Data</th>
                      <th className="py-3 px-4">Paciente / Cliente</th>
                      <th className="py-3 px-4">Formulário</th>
                      <th className="py-3 px-4">Serviço</th>
                      <th className="py-3 px-4">Dados de Lote</th>
                      <th className="py-3 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSubmissions.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 text-slate-500 font-mono">
                          {new Date(sub.createdAt).toLocaleDateString('pt-BR')} às{' '}
                          {new Date(sub.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900">{sub.clientName}</p>
                          <p className="text-[11px] text-slate-500">{sub.clientPhone}</p>
                        </td>
                        <td className="py-3 px-4 font-semibold text-purple-800">{sub.formTitle}</td>
                        <td className="py-3 px-4 text-slate-700">{sub.serviceName || 'Procedimento Geral'}</td>
                        <td className="py-3 px-4">
                          {sub.productData?.lotNumber ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[10px]">
                              Lote: {sub.productData.lotNumber}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Sem lote</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedSubmission(sub)}
                            className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer inline-flex"
                          >
                            <span className="material-symbols-outlined text-sm">visibility</span>
                            Ver Ficha
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: PRÉVIA DO FORMULÁRIO (COMO O PACIENTE VÊ) */}
      {/* ==================================================================== */}
      {previewForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-6 bg-gradient-to-r from-purple-700 to-indigo-800 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/20 text-white mb-1.5 inline-block">
                  Prévia do Paciente
                </span>
                <h3 className="text-lg font-bold">{previewForm.title}</h3>
                <p className="text-xs text-purple-100 mt-0.5">{previewForm.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewForm(null)}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-800">
              {previewForm.sections.map((section) => (
                <div key={section.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{section.title}</h4>
                    {section.description && (
                      <p className="text-[11px] text-slate-500 mt-0.5">{section.description}</p>
                    )}
                  </div>

                  <div className="space-y-3.5">
                    {section.fields.map((field) => (
                      <div key={field.id} className="space-y-1">
                        <label className="font-bold text-slate-800 block">
                          {field.label} {field.required && <span className="text-rose-500">*</span>}
                        </label>
                        {field.subLabel && <p className="text-[10px] text-slate-500">{field.subLabel}</p>}

                        {field.type === 'text' && (
                          <input
                            type="text"
                            placeholder={field.placeholder || ''}
                            value={previewAnswers[field.id] || ''}
                            onChange={(e) =>
                              setPreviewAnswers({ ...previewAnswers, [field.id]: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900"
                          />
                        )}

                        {field.type === 'textarea' && (
                          <textarea
                            rows={3}
                            placeholder={field.placeholder || ''}
                            value={previewAnswers[field.id] || ''}
                            onChange={(e) =>
                              setPreviewAnswers({ ...previewAnswers, [field.id]: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900"
                          />
                        )}

                        {field.type === 'boolean' && (
                          <div className="flex items-center gap-4 pt-1">
                            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                              <input
                                type="radio"
                                name={`prev-${field.id}`}
                                checked={previewAnswers[field.id] === true}
                                onChange={() => setPreviewAnswers({ ...previewAnswers, [field.id]: true })}
                              />
                              Sim
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                              <input
                                type="radio"
                                name={`prev-${field.id}`}
                                checked={previewAnswers[field.id] === false}
                                onChange={() => setPreviewAnswers({ ...previewAnswers, [field.id]: false })}
                              />
                              Não
                            </label>
                          </div>
                        )}

                        {field.type === 'boolean_with_text' && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center gap-4">
                              <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                                <input
                                  type="radio"
                                  name={`prev-${field.id}`}
                                  checked={previewAnswers[field.id]?.has === false}
                                  onChange={() =>
                                    setPreviewAnswers({
                                      ...previewAnswers,
                                      [field.id]: { has: false, details: '' },
                                    })
                                  }
                                />
                                Não
                              </label>
                              <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                                <input
                                  type="radio"
                                  name={`prev-${field.id}`}
                                  checked={previewAnswers[field.id]?.has === true}
                                  onChange={() =>
                                    setPreviewAnswers({
                                      ...previewAnswers,
                                      [field.id]: { has: true, details: previewAnswers[field.id]?.details || '' },
                                    })
                                  }
                                />
                                Sim
                              </label>
                            </div>
                            {previewAnswers[field.id]?.has === true && (
                              <div className="space-y-1 pt-0.5">
                                <label className="text-[10px] font-bold text-purple-900 block">
                                  Informe quais medicamentos e dosagem *:
                                </label>
                                <input
                                  type="text"
                                  placeholder={field.placeholder || 'Ex: Medicamento X 50mg 1x/dia'}
                                  value={previewAnswers[field.id]?.details || ''}
                                  onChange={(e) =>
                                    setPreviewAnswers({
                                      ...previewAnswers,
                                      [field.id]: { has: true, details: e.target.value },
                                    })
                                  }
                                  className="w-full px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {field.type === 'select' && (
                          <select
                            value={previewAnswers[field.id] || ''}
                            onChange={(e) =>
                              setPreviewAnswers({ ...previewAnswers, [field.id]: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs text-slate-900"
                          >
                            <option value="">Selecione uma opção...</option>
                            {field.options?.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}

                        {field.type === 'terms_agreement' && (
                          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-purple-50 border border-purple-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={previewAnswers[field.id] === true}
                              onChange={(e) =>
                                setPreviewAnswers({ ...previewAnswers, [field.id]: e.target.checked })
                              }
                              className="mt-0.5 rounded text-purple-600 focus:ring-purple-500"
                            />
                            <span className="text-xs text-purple-950 font-medium leading-relaxed">
                              {field.subLabel || 'Li e concordo com os termos e orientações descritos.'}
                            </span>
                          </label>
                        )}

                        {field.type === 'signature' && (
                          <div className="space-y-1">
                            <input
                              type="text"
                              placeholder={field.placeholder || 'Digite seu nome completo como assinatura'}
                              value={previewAnswers[field.id] || ''}
                              onChange={(e) =>
                                setPreviewAnswers({ ...previewAnswers, [field.id]: e.target.value })
                              }
                              className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-serif text-slate-900"
                            />
                            <span className="text-[10px] text-slate-400">Assinatura digital com validade legal</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {/* Seção Técnica de Lote / Diluição (Se aplicável) */}
              {previewForm.hasProductDataSection && (
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-amber-700 text-base">vaccines</span>
                    <div>
                      <h4 className="text-xs font-bold text-amber-950">
                        Dados do Produto & Lote (Ficha Técnica da Clínica)
                      </h4>
                      <p className="text-[10px] text-amber-800">
                        Preenchido pelo profissional responsável no momento do atendimento.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="text-[10px] font-bold text-amber-900 block mb-0.5">Data da Diluição</span>
                      <input
                        type="date"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-amber-900 block mb-0.5">Volume de Diluição</span>
                      <input
                        type="text"
                        placeholder="Ex: 2,0 ml salina"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-amber-900 block mb-0.5">Nº do Lote</span>
                      <input
                        type="text"
                        placeholder="Ex: BOTOX-2026-X8"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-amber-900 block mb-0.5">Data de Validade</span>
                      <input
                        type="date"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-amber-900 block mb-0.5">Data da Aplicação</span>
                      <input
                        type="date"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewForm(null)}
                className="px-5 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs cursor-pointer shadow-xs"
              >
                Fechar Prévia
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL: VISUALIZAR PRONTUÁRIO / FICHA PREENCHIDA COM IMPRESSÃO */}
      {/* ==================================================================== */}
      {selectedSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-5 bg-gradient-to-r from-purple-800 to-indigo-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200">
                  Prontuário Individual do Paciente
                </span>
                <h3 className="text-base font-bold text-white">{selectedSubmission.clientName}</h3>
                <p className="text-xs text-purple-100">
                  {selectedSubmission.formTitle} • {selectedSubmission.serviceName || 'Procedimento'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">print</span>
                  Imprimir Ficha
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSubmission(null)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-800">
              {/* Header de Identificação */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Paciente</span>
                  <span className="font-bold text-slate-900 text-sm">{selectedSubmission.clientName}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Telefone WhatsApp</span>
                  <span className="font-mono text-slate-700">{selectedSubmission.clientPhone}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Data do Preenchimento</span>
                  <span className="text-slate-700">
                    {new Date(selectedSubmission.createdAt).toLocaleDateString('pt-BR')} às{' '}
                    {new Date(selectedSubmission.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>

              {/* Respostas da Anamnese */}
              <div className="space-y-3">
                <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-200 pb-2">
                  <span className="material-symbols-outlined text-purple-700 text-base">clinical_notes</span>
                  Questionário de Anamnese & Respostas
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(selectedSubmission.answers || {}).map(([key, val]) => {
                    const label = resolveAnswerLabel(key, forms);
                    const formattedVal = formatAnswerValuePt(key, val);
                    const alert = isMedicalAlert(key, val);

                    return (
                      <div
                        key={key}
                        className={`p-3 rounded-xl border text-xs ${
                          alert
                            ? 'bg-amber-50 border-amber-300 text-amber-950 font-medium'
                            : 'bg-white border-slate-200 text-slate-800'
                        }`}
                      >
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                          {label}
                        </span>
                        <span className="font-bold text-slate-900 text-xs block">
                          {formattedVal}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Dados do Produto & Diluição (Ficha de Lote) */}
              {selectedSubmission.productData && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
                  <h4 className="font-bold text-sm text-amber-950 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-amber-700 text-base">vaccines</span>
                    Ficha Técnica do Injetável (Lote & Diluição)
                  </h4>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                      <span className="text-[10px] font-bold text-amber-800 block">Nº do Lote</span>
                      <span className="font-bold text-slate-900">{selectedSubmission.productData.lotNumber || '-'}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                      <span className="text-[10px] font-bold text-amber-800 block">Data de Diluição</span>
                      <span className="font-bold text-slate-900">{selectedSubmission.productData.dilutionDate || '-'}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                      <span className="text-[10px] font-bold text-amber-800 block">Volume Diluído</span>
                      <span className="font-bold text-slate-900">{selectedSubmission.productData.dilutionVolume || '-'}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                      <span className="text-[10px] font-bold text-amber-800 block">Data de Validade</span>
                      <span className="font-bold text-slate-900">{selectedSubmission.productData.expirationDate || '-'}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                      <span className="text-[10px] font-bold text-amber-800 block">Data da Aplicação</span>
                      <span className="font-bold text-slate-900">{selectedSubmission.productData.applicationDate || '-'}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Assinatura */}
              {selectedSubmission.signature && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Assinatura Digital do Paciente
                    </span>
                    <span className="font-serif italic text-base text-slate-900">
                      {selectedSubmission.signature}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300">
                    Consentimento Registrado
                  </span>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedSubmission(null)}
                className="px-5 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs cursor-pointer shadow-xs"
              >
                Concluir Visualização
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
