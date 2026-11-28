import React, { useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

interface ClientInfo {
  name?: string;
  businessName?: string;
  email?: string;
  phone?: string;
}

interface ContractModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept: () => void;
  clientInfo?: ClientInfo;
}

export const ContractModal: React.FC<ContractModalProps> = ({
  isOpen,
  onClose,
  onAccept,
  clientInfo,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);

  // Travar o scroll do body enquanto o modal estiver aberto e fechar com ESC
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const {
    name = '',
    businessName = '',
    email = '',
    phone = '',
  } = clientInfo || {};

  const todayFormatted = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const handlePrint = () => {
    window.print();
  };

  const modalMarkup = (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 md:p-8 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl lg:max-w-5xl w-full h-[94vh] max-h-[920px] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header Fixo */}
        <div className="px-5 sm:px-8 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/30 text-purple-300 border border-purple-400/30 flex items-center justify-center font-bold shrink-0">
              <span className="material-symbols-outlined text-xl">description</span>
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-white leading-tight">
                Contrato de Licenciamento e Prestação de Serviços
              </h3>
              <p className="text-[11px] text-slate-400">
                Plataforma Serviços Agenda &bull; Termos Jurídicos Oficiais
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer hidden sm:flex items-center gap-1.5 text-xs font-semibold"
              title="Imprimir ou Salvar em PDF"
            >
              <span className="material-symbols-outlined text-base">print</span>
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
              title="Fechar"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        {/* Banner Informativo de Aceite */}
        <div className="bg-purple-50/80 border-b border-purple-100 px-6 py-2.5 flex items-center justify-between text-xs text-purple-900 shrink-0">
          <span className="flex items-center gap-2">
            <span className="material-symbols-outlined text-purple-600 text-base">verified</span>
            <strong>Documento Jurídico:</strong> Leia todas as cláusulas atentamente antes de aceitar.
          </span>
          <span className="text-[11px] text-purple-700 hidden md:inline">
            Válido eletronicamente conforme MP 2.200-2/2001
          </span>
        </div>

        {/* Conteúdo do Contrato com Scroll */}
        <div
          ref={contentRef}
          className="flex-1 overflow-y-auto px-6 sm:px-12 md:px-16 py-8 sm:py-10 text-slate-800 text-sm sm:text-[15px] leading-relaxed sm:leading-loose space-y-7 font-sans select-text scroll-smooth"
        >
          {/* Título Principal */}
          <div className="text-center pb-6 border-b border-slate-200">
            <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold uppercase tracking-wider mb-2">
              Instrumento Jurídico Particular
            </span>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 uppercase tracking-tight">
              CONTRATO DE LICENCIAMENTO DE USO DE PLATAFORMA DIGITAL E PRESTAÇÃO DE SERVIÇOS TECNOLÓGICOS
            </h1>
            <h2 className="text-sm sm:text-base font-bold text-purple-700 mt-1 uppercase">
              PLATAFORMA SERVIÇOS AGENDA
            </h2>
          </div>

          {/* Qualificação das Partes */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <p className="font-semibold text-slate-900">
              Pelo presente instrumento particular, as partes abaixo identificadas:
            </p>

            <div className="space-y-1.5 pl-3 border-l-2 border-purple-500">
              <p className="font-bold text-slate-900 text-xs sm:text-sm">
                CONTRATADA – FORNECEDORA DA PLATAFORMA
              </p>
              <p><strong>Razão Social:</strong> SERVIÇOS AGENDA TECNOLOGIA E SERVICOS DIGITAIS LTDA</p>
              <p><strong>Nome Fantasia:</strong> SERVIÇOS AGENDA</p>
              <p><strong>CNPJ:</strong> Registrado e ativo nos termos da legislação federal</p>
              <p><strong>Plataforma Web:</strong> servicosagenda.com.br</p>
              <p className="text-xs text-slate-500 italic">Doravante denominada simplesmente CONTRATADA.</p>
            </div>

            <div className="space-y-1.5 pl-3 border-l-2 border-indigo-500 pt-2 border-t border-slate-200">
              <p className="font-bold text-slate-900 text-xs sm:text-sm">
                CONTRATANTE – EMPRESA USUÁRIA
              </p>
              <p>
                <strong>Razão Social / Nome Comercial:</strong>{' '}
                <span className="font-semibold text-purple-900 bg-purple-100/70 px-2 py-0.5 rounded">
                  {businessName || 'Empresa Cadastrada no Formulário'}
                </span>
              </p>
              <p>
                <strong>Representante Legal:</strong>{' '}
                <span className="font-semibold text-purple-900 bg-purple-100/70 px-2 py-0.5 rounded">
                  {name || 'Responsável Legal'}
                </span>
              </p>
              <p>
                <strong>E-mail:</strong>{' '}
                <span className="font-mono text-purple-900">
                  {email || 'Email informado no cadastro'}
                </span>
              </p>
              <p>
                <strong>Telefone / WhatsApp:</strong>{' '}
                <span className="font-mono text-purple-900">
                  {phone || 'Telefone informado no cadastro'}
                </span>
              </p>
              <p className="text-xs text-slate-500 italic">Doravante denominada simplesmente CONTRATANTE.</p>
            </div>

            <p className="pt-2 text-xs text-slate-600">
              As partes celebram o presente contrato, mediante as cláusulas e condições seguintes:
            </p>
          </div>

          {/* CLÁUSULA 1ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">1</span>
              CLÁUSULA 1ª – DO OBJETO
            </h3>
            <p className="text-justify">
              <strong>1.1.</strong> O presente contrato tem por objeto o licenciamento temporário, não exclusivo e intransferível de uso da plataforma digital denominada <strong>SERVIÇOS AGENDA</strong>, disponibilizada pela CONTRATADA à CONTRATANTE.
            </p>
            <p className="text-justify">
              <strong>1.2.</strong> A plataforma tem como finalidade oferecer ferramentas tecnológicas para facilitar a organização, administração, comunicação, divulgação e relacionamento comercial entre a CONTRATANTE e seus respectivos clientes.
            </p>
            <p className="text-justify">
              <strong>1.3.</strong> A contratação compreende exclusivamente a disponibilização das funcionalidades previstas no plano contratado, não constituindo sociedade, franquia, representação comercial, vínculo empregatício ou parceria operacional entre as partes.
            </p>
          </section>

          {/* CLÁUSULA 2ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">2</span>
              CLÁUSULA 2ª – DAS FUNCIONALIDADES DA PLATAFORMA
            </h3>
            <p className="text-justify">
              <strong>2.1.</strong> A plataforma <strong>SERVIÇOS AGENDA</strong> poderá disponibilizar, conforme o plano contratado:
            </p>
            <ul className="list-disc pl-6 space-y-1 text-slate-700">
              <li>Sistema de agendamento online de serviços;</li>
              <li>Agenda digital e gerenciamento de horários;</li>
              <li>Sistema de controle financeiro;</li>
              <li>Cadastro e gerenciamento de clientes;</li>
              <li>Chatbot e atendimento automatizado;</li>
              <li>Integração e automações com WhatsApp;</li>
              <li>Ferramentas de marketing e campanhas;</li>
              <li>Gestão de pós-vendas e relacionamento com clientes;</li>
              <li>Controle de equipe e colaboradores;</li>
              <li>Controle de produtos e estoque;</li>
              <li>Relatórios administrativos e financeiros;</li>
              <li>Personalização com logomarca, cores e identidade visual da empresa;</li>
              <li>Portal de acesso para clientes;</li>
              <li>Outras funcionalidades disponibilizadas ou contratadas.</li>
            </ul>
            <p className="text-justify">
              <strong>2.2.</strong> As funcionalidades poderão ser atualizadas, aperfeiçoadas ou modificadas pela CONTRATADA, observadas as características essenciais do plano contratado.
            </p>
            <p className="text-justify">
              <strong>2.3.</strong> Recursos que dependam de serviços externos, como WhatsApp, meios de pagamento ou ferramentas de terceiros, poderão estar sujeitos a condições, tarifas e limitações próprias desses fornecedores.
            </p>
          </section>

          {/* CLÁUSULA 3ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">3</span>
              CLÁUSULA 3ª – DA NATUREZA TECNOLÓGICA E DA INTERMEDIAÇÃO
            </h3>
            <p className="text-justify">
              <strong>3.1.</strong> A CONTRATADA atua exclusivamente como fornecedora de tecnologia, disponibilizando um ambiente digital que permite à CONTRATANTE organizar e administrar seus serviços e facilitar o contato com seus clientes.
            </p>
            <p className="text-justify">
              <strong>3.2.</strong> A <strong>SERVIÇOS AGENDA</strong> não executa, supervisiona, fiscaliza ou garante os serviços oferecidos pela CONTRATANTE aos consumidores finais.
            </p>
            <p className="text-justify">
              <strong>3.3.</strong> A plataforma constitui ferramenta tecnológica de conexão e gestão, não participando da negociação, contratação ou execução dos serviços realizados entre a CONTRATANTE e seus clientes, salvo quando houver serviço adicional expressamente contratado com a CONTRATADA.
            </p>
          </section>

          {/* CLÁUSULA 4ª - DESTAQUE */}
          <section className="space-y-2 p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
            <h3 className="font-bold text-amber-950 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-amber-200 text-amber-900 flex items-center justify-center text-xs font-black">4</span>
              CLÁUSULA 4ª – DA RESPONSABILIDADE EXCLUSIVA PELOS SERVIÇOS PRESTADOS AOS CLIENTES
            </h3>
            <p className="text-justify">
              <strong>4.1.</strong> A CONTRATANTE reconhece expressamente que a SERVIÇOS AGENDA é exclusivamente uma plataforma tecnológica, não sendo a empresa responsável pela prestação dos serviços que a CONTRATANTE oferece ou comercializa aos seus clientes.
            </p>
            <p className="text-justify">
              <strong>4.2.</strong> Toda negociação, contratação, execução, cobrança, entrega, qualidade, segurança e garantia dos serviços oferecidos pela CONTRATANTE serão de responsabilidade da própria CONTRATANTE, nos limites da legislação aplicável.
            </p>
            <p className="text-justify">
              <strong>4.3.</strong> A CONTRATADA não integra os contratos de prestação de serviços celebrados entre a CONTRATANTE e seus consumidores finais.
            </p>
            <p className="text-justify font-semibold text-amber-900">
              <strong>4.4.</strong> São de responsabilidade da CONTRATANTE, entre outras obrigações:
            </p>
            <ul className="list-[lower-alpha] pl-6 space-y-1 text-amber-900">
              <li>Cumprimento dos serviços agendados;</li>
              <li>Qualidade e segurança dos serviços realizados;</li>
              <li>Atendimento, reclamações e suporte aos consumidores;</li>
              <li>Cancelamentos, remarcações e reembolsos;</li>
              <li>Cobranças, pagamentos e emissão de documentos fiscais;</li>
              <li>Danos materiais, morais ou físicos decorrentes dos serviços prestados;</li>
              <li>Cumprimento das normas sanitárias, profissionais, comerciais e de defesa do consumidor;</li>
              <li>Conduta de funcionários, prestadores, parceiros e colaboradores;</li>
              <li>Veracidade dos anúncios, preços, promoções e informações divulgadas.</li>
            </ul>
            <p className="text-justify">
              <strong>4.5.</strong> A CONTRATADA não será responsável por descumprimentos contratuais, falhas, atrasos, acidentes, prejuízos ou conflitos decorrentes exclusivamente da atuação da CONTRATANTE ou de seus profissionais, quando não houver participação ou falha imputável à plataforma.
            </p>
            <p className="text-justify">
              <strong>4.6.</strong> A utilização da plataforma não significa que a SERVIÇOS AGENDA recomenda, certifica, garante ou assume responsabilidade pela qualidade dos serviços anunciados pela CONTRATANTE.
            </p>
            <p className="text-justify">
              <strong>4.7.</strong> Eventuais reclamações relativas aos serviços contratados pelos consumidores deverão ser encaminhadas à CONTRATANTE, responsável por sua análise e resolução.
            </p>
            <p className="text-justify">
              <strong>4.8.</strong> Esta cláusula não exclui a responsabilidade da CONTRATADA por defeitos próprios da plataforma, falhas de segurança imputáveis à sua atuação, descumprimento deste contrato ou demais responsabilidades que não possam ser afastadas pela legislação brasileira.
            </p>
          </section>

          {/* CLÁUSULA 5ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">5</span>
              CLÁUSULA 5ª – DAS OBRIGAÇÕES DA CONTRATADA
            </h3>
            <p className="text-justify">
              <strong>5.1.</strong> Compete à SERVIÇOS AGENDA:
            </p>
            <ul className="list-[lower-alpha] pl-6 space-y-1 text-slate-700">
              <li>Disponibilizar o acesso à plataforma conforme o plano contratado;</li>
              <li>Manter a infraestrutura tecnológica sob sua responsabilidade;</li>
              <li>Realizar manutenção, correções e atualizações necessárias;</li>
              <li>Oferecer suporte técnico nos canais e horários informados;</li>
              <li>Adotar medidas razoáveis de segurança para proteção das informações;</li>
              <li>Comunicar alterações relevantes que afetem a utilização dos serviços;</li>
              <li>Tratar dados pessoais conforme a legislação aplicável.</li>
            </ul>
            <p className="text-justify">
              <strong>5.2.</strong> A CONTRATADA poderá realizar manutenções programadas ou emergenciais, buscando minimizar interrupções.
            </p>
          </section>

          {/* CLÁUSULA 6ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">6</span>
              CLÁUSULA 6ª – DAS OBRIGAÇÕES DA CONTRATANTE
            </h3>
            <p className="text-justify">
              <strong>6.1.</strong> São obrigações da CONTRATANTE:
            </p>
            <ul className="list-[lower-alpha] pl-6 space-y-1 text-slate-700">
              <li>Fornecer informações verdadeiras e atualizadas;</li>
              <li>Utilizar a plataforma para atividades lícitas;</li>
              <li>Manter a confidencialidade de suas credenciais de acesso;</li>
              <li>Cadastrar corretamente seus serviços, preços, horários e profissionais;</li>
              <li>Prestar atendimento adequado aos seus clientes;</li>
              <li>Obter autorizações, licenças e registros profissionais necessários;</li>
              <li>Cumprir as normas do Código de Defesa do Consumidor e demais legislações aplicáveis;</li>
              <li>Efetuar pontualmente os pagamentos contratados;</li>
              <li>Respeitar a legislação de proteção de dados pessoais;</li>
              <li>Não utilizar a plataforma para fraudes, mensagens ilícitas ou práticas comerciais abusivas.</li>
            </ul>
          </section>

          {/* CLÁUSULA 7ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">7</span>
              CLÁUSULA 7ª – DO PAGAMENTO E DA MENSALIDADE
            </h3>
            <p className="text-justify">
              <strong>7.1.</strong> Pela utilização da plataforma, a CONTRATANTE pagará os valores referentes ao plano escolhido no momento da contratação (Plano Starter, Pro ou Enterprise), com período de teste gratuito de 14 dias sem cobrança inicial.
            </p>
            <p className="text-justify">
              <strong>7.2.</strong> O atraso no pagamento poderá gerar multa de 2% sobre o valor vencido, acrescida de juros de mora de 1% ao mês, calculados proporcionalmente, respeitada a legislação aplicável.
            </p>
            <p className="text-justify">
              <strong>7.3.</strong> Após notificação e prazo de regularização de 10 dias corridos, o acesso poderá ser suspenso por inadimplência.
            </p>
            <p className="text-justify">
              <strong>7.4.</strong> Serviços adicionais, integrações, personalizações especiais ou consumo de ferramentas externas poderão ser cobrados separadamente, mediante informação e aceite da CONTRATANTE.
            </p>
          </section>

          {/* CLÁUSULA 8ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">8</span>
              CLÁUSULA 8ª – DO SISTEMA FINANCEIRO E DOS PAGAMENTOS DOS CLIENTES
            </h3>
            <p className="text-justify">
              <strong>8.1.</strong> O módulo financeiro disponibilizado pela SERVIÇOS AGENDA constitui ferramenta de organização, registro, controle e acompanhamento das movimentações financeiras da CONTRATANTE.
            </p>
            <p className="text-justify">
              <strong>8.2.</strong> A CONTRATANTE será responsável pela exatidão dos lançamentos, informações fiscais, cobranças e obrigações tributárias relacionadas às suas atividades.
            </p>
            <p className="text-justify">
              <strong>8.3.</strong> A disponibilização de ferramentas financeiras não caracteriza a CONTRATADA como instituição financeira, contadora, administradora de recursos ou garantidora de pagamentos.
            </p>
            <p className="text-justify">
              <strong>8.4.</strong> Caso sejam disponibilizadas integrações com intermediadores de pagamento, as respectivas operações estarão sujeitas às condições contratuais dos prestadores envolvidos.
            </p>
            <p className="text-justify">
              <strong>8.5.</strong> A CONTRATADA responderá pelas obrigações diretamente assumidas quanto ao funcionamento e à segurança dos módulos financeiros sob seu controle.
            </p>
          </section>

          {/* CLÁUSULA 9ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">9</span>
              CLÁUSULA 9ª – DO CHATBOT, WHATSAPP E MARKETING
            </h3>
            <p className="text-justify">
              <strong>9.1.</strong> A plataforma poderá oferecer ferramentas de chatbot, mensagens automatizadas, lembretes, campanhas promocionais e acompanhamento pós-venda.
            </p>
            <p className="text-justify">
              <strong>9.2.</strong> A CONTRATANTE será responsável pelo conteúdo das mensagens, ofertas, promoções e informações comerciais enviadas aos seus clientes.
            </p>
            <p className="text-justify">
              <strong>9.3.</strong> A CONTRATANTE deverá respeitar as regras aplicáveis à publicidade, proteção de dados, privacidade e comunicação eletrônica, incluindo a obtenção de consentimento quando exigido por lei.
            </p>
            <p className="text-justify">
              <strong>9.4.</strong> A CONTRATADA não garante resultados comerciais específicos, aumento de faturamento, conversão de vendas ou entrega de mensagens por serviços de terceiros.
            </p>
            <p className="text-justify">
              <strong>9.5.</strong> A CONTRATADA continuará responsável pelas falhas técnicas e obrigações relacionadas aos serviços de automação diretamente fornecidos por ela.
            </p>
          </section>

          {/* CLÁUSULA 10ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">10</span>
              CLÁUSULA 10ª – DA PERSONALIZAÇÃO DA PLATAFORMA
            </h3>
            <p className="text-justify">
              <strong>10.1.</strong> A CONTRATANTE poderá utilizar sua logomarca, cores e identidade visual na plataforma, conforme as funcionalidades do plano contratado.
            </p>
            <p className="text-justify">
              <strong>10.2.</strong> A CONTRATANTE declara possuir os direitos ou autorizações necessários para utilizar as marcas, imagens e materiais disponibilizados.
            </p>
            <p className="text-justify">
              <strong>10.3.</strong> A personalização não transfere à CONTRATANTE a propriedade intelectual do software, código-fonte, infraestrutura ou tecnologia da SERVIÇOS AGENDA.
            </p>
          </section>

          {/* CLÁUSULA 11ª */}
          <section className="space-y-2 p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200">
            <h3 className="font-bold text-indigo-950 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-indigo-200 text-indigo-900 flex items-center justify-center text-xs font-black">11</span>
              CLÁUSULA 11ª – DA PROTEÇÃO DE DADOS E DA LGPD
            </h3>
            <p className="text-justify">
              <strong>11.1.</strong> As partes comprometem-se a cumprir a Lei nº 13.709/2018, Lei Geral de Proteção de Dados Pessoais – LGPD.
            </p>
            <p className="text-justify">
              <strong>11.2.</strong> Em relação aos dados dos clientes cadastrados e tratados pela CONTRATANTE por meio da plataforma, a CONTRATANTE atuará, em regra, como controladora, cabendo à CONTRATADA atuar como operadora quando tratar dados em nome da CONTRATANTE e conforme suas instruções legítimas.
            </p>
            <p className="text-justify">
              <strong>11.3.</strong> A CONTRATADA poderá atuar como controladora independente em relação aos dados necessários à administração de sua própria relação contratual, segurança e cumprimento de obrigações legais.
            </p>
            <p className="text-justify">
              <strong>11.4.</strong> A CONTRATANTE será responsável por definir as finalidades e bases legais adequadas para o tratamento de dados pessoais de seus clientes.
            </p>
            <p className="text-justify">
              <strong>11.5.</strong> A CONTRATADA deverá adotar medidas técnicas e administrativas de segurança compatíveis com os riscos envolvidos e comunicar à CONTRATANTE incidentes relevantes envolvendo dados sob seu tratamento, sem demora injustificada.
            </p>
            <p className="text-justify">
              <strong>11.6.</strong> As partes deverão cooperar para o atendimento dos direitos dos titulares, incidentes de segurança e obrigações legais, conforme suas respectivas responsabilidades.
            </p>
            <p className="text-justify">
              <strong>11.7.</strong> Encerrado o contrato, a CONTRATANTE poderá solicitar a exportação de seus dados em formato tecnicamente disponível, dentro do prazo estabelecido na Cláusula 14ª, ressalvadas as hipóteses legais de retenção.
            </p>
          </section>

          {/* CLÁUSULA 12ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">12</span>
              CLÁUSULA 12ª – DA DISPONIBILIDADE E LIMITAÇÕES TECNOLÓGICAS
            </h3>
            <p className="text-justify">
              <strong>12.1.</strong> A CONTRATADA buscará manter a plataforma em condições adequadas de funcionamento, ressalvadas manutenções, atualizações e situações externas fora de seu controle razoável.
            </p>
            <p className="text-justify">
              <strong>12.2.</strong> Falhas de conexão à internet, interrupções em serviços externos, instabilidades de provedores e indisponibilidades de sistemas de terceiros poderão afetar determinadas funcionalidades.
            </p>
            <p className="text-justify">
              <strong>12.3.</strong> A CONTRATADA deverá adotar providências razoáveis para solucionar problemas técnicos sob sua responsabilidade.
            </p>
            <p className="text-justify">
              <strong>12.4.</strong> Eventuais limitações de disponibilidade não afastam os direitos da CONTRATANTE em caso de falhas imputáveis à CONTRATADA ou descumprimento das condições contratadas.
            </p>
          </section>

          {/* CLÁUSULA 13ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">13</span>
              CLÁUSULA 13ª – DA PROPRIEDADE INTELECTUAL
            </h3>
            <p className="text-justify">
              <strong>13.1.</strong> A plataforma <strong>SERVIÇOS AGENDA</strong>, incluindo sua estrutura, software, códigos, funcionalidades, design e tecnologia, permanece de propriedade de seus respectivos titulares.
            </p>
            <p className="text-justify">
              <strong>13.2.</strong> A CONTRATANTE recebe apenas o direito de utilização durante a vigência contratual.
            </p>
            <p className="text-justify">
              <strong>13.3.</strong> É proibida a reprodução, revenda, distribuição, engenharia reversa ou exploração não autorizada da tecnologia, observadas as exceções previstas em lei.
            </p>
          </section>

          {/* CLÁUSULA 14ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">14</span>
              CLÁUSULA 14ª – DA VIGÊNCIA E RESCISÃO
            </h3>
            <p className="text-justify">
              <strong>14.1.</strong> O presente contrato vigorará por prazo indeterminado, com renovação mensal vinculada à manutenção do plano ativo.
            </p>
            <p className="text-justify">
              <strong>14.2.</strong> Ao término de cada período, o contrato poderá ser renovado automaticamente mediante as condições acordadas entre as partes.
            </p>
            <p className="text-justify">
              <strong>14.3.</strong> Qualquer parte poderá solicitar a rescisão mediante comunicação escrita com antecedência mínima de 30 dias, observadas eventuais condições de permanência expressamente pactuadas e legalmente válidas.
            </p>
            <p className="text-justify">
              <strong>14.4.</strong> O contrato poderá ser rescindido por descumprimento contratual relevante, observados os prazos de correção aplicáveis, ou imediatamente em caso de uso ilícito grave da plataforma.
            </p>
            <p className="text-justify">
              <strong>14.5.</strong> Após o encerramento, a CONTRATANTE terá 30 dias corridos para solicitar a exportação de seus dados, quando tecnicamente disponível, antes de sua eliminação ou anonimização, ressalvadas obrigações legais de conservação.
            </p>
            <p className="text-justify">
              <strong>14.6.</strong> O encerramento não elimina obrigações financeiras vencidas ou responsabilidades decorrentes de fatos anteriores.
            </p>
          </section>

          {/* CLÁUSULA 15ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">15</span>
              CLÁUSULA 15ª – DA AUSÊNCIA DE VÍNCULO COM OS CLIENTES DA CONTRATANTE
            </h3>
            <p className="text-justify">
              <strong>15.1.</strong> A CONTRATANTE reconhece que seus clientes são consumidores de seus próprios produtos e serviços, não se tornando, apenas pelo uso do sistema de agendamento, clientes dos serviços profissionais da CONTRATADA.
            </p>
            <p className="text-justify">
              <strong>15.2.</strong> A <strong>SERVIÇOS AGENDA</strong> não contrata profissionais, não estabelece preços, não realiza procedimentos e não assume obrigações de execução dos serviços oferecidos pela CONTRATANTE.
            </p>
            <p className="text-justify">
              <strong>15.3.</strong> A CONTRATANTE deverá identificar-se claramente perante seus clientes como responsável pela prestação dos serviços, inclusive nas informações de seu estabelecimento disponibilizadas na plataforma.
            </p>
            <p className="text-justify">
              <strong>15.4.</strong> A CONTRATANTE compromete-se a não divulgar informações que induzam o consumidor a acreditar que a SERVIÇOS AGENDA é a prestadora dos serviços anunciados.
            </p>
            <p className="text-justify">
              <strong>15.5.</strong> Caso a CONTRATADA seja envolvida em reclamação ou demanda decorrente exclusivamente de ato ou omissão da CONTRATANTE, esta deverá colaborar com esclarecimentos, documentos e providências necessárias, respondendo pelos prejuízos que comprovadamente lhe sejam imputáveis, observada a legislação aplicável e os direitos de terceiros.
            </p>
          </section>

          {/* CLÁUSULA 16ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">16</span>
              CLÁUSULA 16ª – DA LIMITAÇÃO DE RESPONSABILIDADE
            </h3>
            <p className="text-justify">
              <strong>16.1.</strong> Cada parte responderá pelos danos e prejuízos decorrentes de suas próprias ações, omissões, falhas ou descumprimentos contratuais, na extensão estabelecida pela legislação aplicável.
            </p>
            <p className="text-justify">
              <strong>16.2.</strong> A CONTRATADA não garante o sucesso comercial da CONTRATANTE, a quantidade de agendamentos, a obtenção de clientes ou o aumento de receita.
            </p>
            <p className="text-justify">
              <strong>16.3.</strong> Nenhuma disposição deste contrato poderá ser interpretada como exclusão de responsabilidade por dolo, culpa grave, violação de direitos legalmente protegidos ou outras hipóteses em que a legislação proíba a limitação de responsabilidade.
            </p>
          </section>

          {/* CLÁUSULA 17ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">17</span>
              CLÁUSULA 17ª – DAS DISPOSIÇÕES GERAIS
            </h3>
            <p className="text-justify">
              <strong>17.1.</strong> A eventual tolerância de uma parte quanto ao descumprimento de obrigação não representará renúncia a seus direitos.
            </p>
            <p className="text-justify">
              <strong>17.2.</strong> Alterações relevantes nas condições contratadas deverão ser informadas à CONTRATANTE, respeitados os direitos previstos em lei.
            </p>
            <p className="text-justify">
              <strong>17.3.</strong> O presente instrumento poderá ser assinado física ou eletronicamente, pelos meios admitidos na legislação brasileira, tendo plena validade jurídica.
            </p>
            <p className="text-justify">
              <strong>17.4.</strong> Este contrato deverá ser interpretado em conformidade com o Código Civil, o Código de Defesa do Consumidor, quando aplicável, a LGPD e demais normas pertinentes.
            </p>
          </section>

          {/* CLÁUSULA 18ª */}
          <section className="space-y-2">
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center text-xs font-black">18</span>
              CLÁUSULA 18ª – DO FORO
            </h3>
            <p className="text-justify">
              <strong>18.1.</strong> As partes elegem o foro da Comarca de São Paulo/SP para solucionar controvérsias decorrentes deste contrato, desde que respeitadas as regras legais de competência e eventuais direitos de foro assegurados pela legislação.
            </p>
          </section>

          {/* Fecho com Assinaturas */}
          <div className="pt-6 border-t-2 border-slate-200 space-y-6">
            <p className="text-center font-semibold text-slate-800">
              E, por estarem de acordo, firmam o presente instrumento em formato digital.
            </p>
            <p className="text-center text-xs text-slate-500">
              Data de Assinatura Eletrônica: <strong>{todayFormatted}</strong>
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                <div className="h-10 flex items-center justify-center">
                  <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                    ✓ ASSINADO DIGITALMENTE
                  </span>
                </div>
                <div className="border-t border-slate-300 pt-2">
                  <p className="font-bold text-slate-900 text-xs">CONTRATADA</p>
                  <p className="text-[11px] text-slate-600">SERVIÇOS AGENDA TECNOLOGIA LTDA</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
                <div className="h-10 flex items-center justify-center">
                  <span className="text-xs font-mono font-bold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-md border border-purple-200">
                    AGUARDANDO ACEITE ELETRÔNICO
                  </span>
                </div>
                <div className="border-t border-slate-300 pt-2">
                  <p className="font-bold text-slate-900 text-xs">CONTRATANTE</p>
                  <p className="text-[11px] text-slate-600">
                    {businessName || name || 'EMPRESA USUÁRIA'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer com Ações */}
        <div className="px-5 sm:px-8 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500 text-center sm:text-left">
            Ao clicar em <strong>&quot;Li e Aceito o Contrato&quot;</strong>, você concorda com todas as 18 cláusulas acima.
          </p>

          <div className="flex items-center gap-3 w-full sm:w-auto shrink-0 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Fechar sem Aceitar
            </button>
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-md shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-base">check_circle</span>
              <span>Li e Aceito o Contrato</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalMarkup, document.body)
    : modalMarkup;
};
