import type { Metadata } from "next";
import Link from "next/link";

import { site, whatsappLink } from "@/lib/site";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description:
    "As regras de uso da LumenzIA: o serviço, planos, cancelamento, responsabilidades e LGPD.",
};

// Contrato entre a LumenzIA e a clínica. Razão social, CNPJ e endereço vêm de site.company
// (src/lib/site.ts). O texto deve ser revisado por um advogado; ao mudar algo importante, troque a
// data de "Última atualização" e avise as clínicas por e-mail com 30 dias de antecedência.
export default function TermsPage() {
  const company = `${site.company.legalName || "[RAZÃO SOCIAL]"}, CNPJ ${
    site.company.cnpj || "[00.000.000/0000-00]"
  }`;

  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-24 [&_h2]:mt-12 [&_h2]:mb-4 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-4 [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_ul]:text-muted-foreground">
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        Termos de Uso
      </h1>
      <p className="!mt-3 text-sm">
        Última atualização: 29 de novembro de 2026
      </p>

      <p>
        Estes termos regem o uso da {site.name}, serviço oferecido por {company}
        , com sede em {site.company.address || "[ENDEREÇO COMPLETO]"} (&quot;
        {site.name}&quot;, &quot;nós&quot;), pela clínica, profissional ou
        empresa que cria uma conta (&quot;clínica&quot;, &quot;você&quot;). Ao
        criar a conta ou usar o serviço, você concorda com estes termos e com a{" "}
        <Link
          href="/privacidade"
          className="text-primary underline underline-offset-4"
        >
          Política de Privacidade
        </Link>
        .
      </p>

      <h2>1. O serviço</h2>
      <p>
        A {site.name} é uma assistente de inteligência artificial que responde
        os pacientes da clínica no WhatsApp e no Instagram, tira dúvidas com as
        informações cadastradas pela clínica, marca, remarca e cancela horários
        na agenda conectada, envia lembretes e retomadas e organiza os contatos
        num funil. A equipe da clínica acompanha tudo pelo painel e pode assumir
        qualquer conversa a qualquer momento.
      </p>
      <p>
        O serviço depende de plataformas de terceiros (WhatsApp e Instagram, da
        Meta; Google Agenda; sistemas de gestão de clínicas; provedores de
        inteligência artificial e de hospedagem). Mudanças, limites ou
        indisponibilidades dessas plataformas podem afetar o funcionamento da{" "}
        {site.name}, e o uso delas também segue os termos de cada uma.
      </p>

      <h2>2. Conta e acesso</h2>
      <ul>
        <li>
          A conta é para empresas e profissionais. Quem a cria declara ter 18
          anos ou mais e poder representar a clínica.
        </li>
        <li>
          Você é responsável pelos dados informados, pela guarda da senha e por
          tudo o que for feito com a sua conta e com as contas da equipe que
          você convidar, inclusive pelas permissões dadas a cada pessoa.
        </li>
        <li>
          Avise-nos imediatamente se suspeitar de uso indevido da sua conta.
        </li>
      </ul>

      <h2>3. Planos, pagamento e cancelamento</h2>
      <ul>
        <li>
          Os planos e preços estão em{" "}
          <Link
            href="/planos"
            className="text-primary underline underline-offset-4"
          >
            /planos
          </Link>
          . A cobrança é mensal, antecipada e renovada automaticamente até você
          cancelar.
        </li>
        <li>
          Cada plano inclui uma quantidade de respostas da IA por ciclo mensal.
          Ao atingir o limite, a assistente para de responder sozinha até a
          renovação (ou troca de plano); as mensagens continuam chegando no
          painel para a equipe responder, e avisamos quando isso acontecer.
        </li>
        <li>
          Se uma renovação não for paga, o acesso continua por até 3 dias de
          tolerância e depois é suspenso até o pagamento.
        </li>
        <li>
          Você pode cancelar a renovação a qualquer momento na tela de
          assinatura. O acesso continua até o fim do período já pago e não há
          multa. Valores de períodos já iniciados não são devolvidos, salvo
          quando a lei exigir.
        </li>
        <li>
          Períodos liberados sem cobrança (teste ou cortesia) terminam sozinhos
          na data informada, sem nenhuma cobrança automática.
        </li>
        <li>
          Podemos mudar preços e planos. Mudanças valem a partir da renovação
          seguinte e são avisadas por e-mail com pelo menos 30 dias de
          antecedência.
        </li>
        <li>
          Custos cobrados diretamente por terceiros não estão incluídos no
          plano, como as tarifas da Meta pelas mensagens enviadas pelo WhatsApp
          da clínica (respostas da assistente além da cota grátis mensal da
          Meta, lembretes, avisos e mensagens de relacionamento), que são pagas
          pela clínica diretamente à Meta.
        </li>
      </ul>

      <h2>4. Responsabilidades da clínica</h2>
      <ul>
        <li>
          Manter corretas e atualizadas as informações que a assistente usa:
          procedimentos, preços, horários, profissionais, perguntas frequentes e
          fotos.
        </li>
        <li>
          Acompanhar as conversas e assumir sempre que o assunto pedir uma
          pessoa, como dúvidas clínicas, reclamações ou urgências.
        </li>
        <li>
          Cumprir as normas da sua atividade, incluindo as regras dos conselhos
          profissionais sobre publicidade e atendimento em saúde, e as leis de
          defesa do consumidor.
        </li>
        <li>
          Ter base legal para tratar os dados dos seus pacientes e informá-los
          de que o atendimento inicial pode ser feito por uma assistente
          virtual.
        </li>
        <li>
          Ter direito de usar as fotos, textos e marcas que cadastrar e
          respeitar as políticas do WhatsApp, do Instagram e do Google.
        </li>
      </ul>

      <h2>5. Sobre a inteligência artificial</h2>
      <p>
        A assistente gera respostas automaticamente a partir das informações da
        clínica. Ela é orientada a não inventar dados e a chamar a equipe quando
        não sabe a resposta, mas pode errar, entender mal uma mensagem ou
        responder de forma incompleta.
      </p>
      <ul>
        <li>
          A assistente não dá diagnóstico, prescrição nem orientação médica, e
          não substitui a avaliação de um profissional.
        </li>
        <li>
          As respostas são enviadas em nome da clínica. Cabe à clínica conferir
          as conversas, corrigir as informações cadastradas e assumir o
          atendimento quando necessário.
        </li>
        <li>
          Agendamentos feitos pela assistente seguem a agenda e os horários
          conectados. Confira periodicamente se a agenda está sincronizada.
        </li>
      </ul>

      <h2>6. Dados pessoais e LGPD</h2>
      <p>
        Sobre os dados dos pacientes da clínica, a clínica é a{" "}
        <strong>controladora</strong> e a {site.name} é a{" "}
        <strong>operadora</strong>: tratamos esses dados só para prestar o
        serviço e conforme as instruções da clínica dadas pelo painel. Sobre os
        dados de cadastro da clínica, a {site.name} é a controladora. Em
        especial:
      </p>
      <ul>
        <li>
          Usamos suboperadores para hospedagem, banco de dados, e-mail e
          inteligência artificial, listados na Política de Privacidade, com
          proteção equivalente à destes termos.
        </li>
        <li>
          Os dados ficam protegidos por controles de acesso por clínica,
          criptografia das chaves de acesso e registro das ações da equipe{" "}
          {site.name}.
        </li>
        <li>
          Se houver um incidente de segurança que afete dados da clínica,
          avisamos a clínica sem demora injustificada, com as informações de que
          dispusermos, para que ela possa cumprir suas obrigações.
        </li>
        <li>
          A clínica pode apagar os dados de um paciente pelo painel e pedir a
          exclusão de todos os dados da conta. Os prazos de guarda estão na
          Política de Privacidade.
        </li>
        <li>
          Ao fim do contrato, os dados podem ser exportados pela clínica e são
          excluídos conforme a Política de Privacidade, exceto o que a lei nos
          obrigar a guardar.
        </li>
      </ul>

      <h2>7. Usos proibidos</h2>
      <ul>
        <li>
          Enviar mensagens em massa, propaganda não solicitada ou conteúdo a
          quem não aceitou receber.
        </li>
        <li>
          Usar o serviço para atividades ilegais, enganosas, discriminatórias ou
          que violem direitos de terceiros.
        </li>
        <li>
          Tentar acessar dados de outras clínicas, burlar limites ou testar a
          segurança do sistema sem autorização por escrito.
        </li>
        <li>
          Revender ou sublicenciar o serviço sem acordo com a {site.name}.
        </li>
      </ul>

      <h2>8. Disponibilidade e suporte</h2>
      <p>
        Trabalhamos para manter o serviço disponível o tempo todo, mas não
        garantimos funcionamento sem interrupções: pode haver manutenção, falhas
        ou indisponibilidade das plataformas de terceiros. O suporte é feito
        pelo WhatsApp{" "}
        <a
          href={whatsappLink("Olá! Preciso de ajuda com a LumenzIA.")}
          className="text-primary underline underline-offset-4"
        >
          {site.whatsappLabel}
        </a>{" "}
        e pelo e-mail{" "}
        <a
          href={`mailto:${site.privacyEmail}`}
          className="text-primary underline underline-offset-4"
        >
          {site.privacyEmail}
        </a>
        .
      </p>

      <h2>9. Propriedade intelectual</h2>
      <p>
        O software, a marca e o conteúdo da {site.name} são nossos. As
        informações, fotos e conversas da clínica continuam sendo da clínica,
        que nos autoriza a usá-las apenas para prestar o serviço.
      </p>

      <h2>10. Limitação de responsabilidade</h2>
      <p>
        Na medida permitida pela lei, a {site.name} não responde por danos
        indiretos, lucros cessantes ou perda de oportunidades, nem por
        consequências de informações incorretas cadastradas pela clínica, de
        respostas não revisadas pela clínica ou de falhas de plataformas de
        terceiros. A responsabilidade total da {site.name} fica limitada ao
        valor pago pela clínica nos 3 meses anteriores ao fato. Nada nestes
        termos afasta a responsabilidade por dolo ou por obrigações que a lei
        não permite limitar.
      </p>

      <h2>11. Suspensão e encerramento</h2>
      <p>
        Podemos suspender ou encerrar a conta em caso de falta de pagamento, uso
        proibido, risco à segurança ou ordem de autoridade, avisando a clínica
        sempre que possível. A clínica pode encerrar a conta a qualquer momento
        pedindo a exclusão pelos canais de contato.
      </p>

      <h2>12. Alterações destes termos</h2>
      <p>
        Podemos atualizar estes termos. Mudanças importantes são avisadas por
        e-mail ou no painel com antecedência, e a data no topo desta página
        mostra a versão em vigor. Continuar usando o serviço depois disso
        significa concordar com a nova versão.
      </p>

      <h2>13. Lei e foro</h2>
      <p>
        Estes termos seguem a lei brasileira. Fica eleito o foro da comarca de
        Cubatão/SP para resolver qualquer questão, salvo quando a lei garantir
        outro foro.
      </p>

      <h2>14. Contato</h2>
      <p>
        Dúvidas sobre estes termos: {site.privacyEmail} ou WhatsApp{" "}
        {site.whatsappLabel}.
      </p>
    </article>
  );
}
