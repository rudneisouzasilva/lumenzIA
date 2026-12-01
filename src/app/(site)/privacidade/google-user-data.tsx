import { aiProviderLabel } from "@/lib/ai/provider";
import { site } from "@/lib/site";

const POLICY_URL =
  "https://developers.google.com/terms/api-services-user-data-policy";

const link = "text-primary underline underline-offset-4";

/**
 * Seção da Política de Privacidade sobre os dados do Google Agenda (verificação OAuth do Google).
 * Fica em português e em inglês porque a equipe de revisão do Google lê em inglês. Ao mudar os
 * escopos (src/lib/google/client.ts) ou o que a IA faz com a agenda, atualize as duas versões.
 */
export function GoogleUserData() {
  const ai = aiProviderLabel();
  return (
    <section id="google" className="scroll-mt-24">
      <h2>6. Dados do Google (Google Agenda)</h2>
      <p>
        A conexão com o Google Agenda é opcional e feita pela própria clínica,
        no painel (Agenda &gt; Google Agenda &gt; Conectar). Ela permite que a
        assistente consulte horários livres e marque, consulte e cancele
        consultas dos pacientes da clínica na agenda que a clínica escolher.
      </p>

      <p>
        <strong>Quais dados do Google acessamos.</strong> Com a autorização da
        clínica, e somente da conta que ela conectar:
      </p>
      <ul>
        <li>
          o endereço de e-mail da conta, para mostrar no painel qual conta está
          conectada;
        </li>
        <li>
          a lista de agendas em que a conta pode criar eventos (identificador e
          nome), para a clínica escolher a agenda de cada profissional;
        </li>
        <li>
          os horários ocupados (livre/ocupado) das agendas escolhidas, sem o
          conteúdo dos compromissos, para oferecer horários livres;
        </li>
        <li>
          nas agendas escolhidas, os eventos de consultas de pacientes: o título
          (procedimento e nome do paciente), o telefone escrito na descrição, o
          horário e o identificador do evento. Eventos sem telefone de paciente,
          como reuniões e bloqueios, são ignorados.
        </li>
      </ul>
      <p>
        Não acessamos outros produtos do Google (como Gmail, Drive ou Contatos),
        nem agendas que a clínica não escolheu. Não criamos dados agregados ou
        anonimizados a partir dos dados do Google.
      </p>

      <p>
        <strong>Como usamos.</strong> Somente para as funções que a clínica vê e
        usa no serviço: mostrar horários livres ao paciente, criar o evento da
        consulta marcada, encontrar as consultas de um paciente quando ele pede
        para confirmar ou cancelar, cancelar o evento a pedido dele e enviar o
        lembrete da consulta pelo WhatsApp. Não usamos dados do Google para
        publicidade, para perfis de usuários, para avaliar crédito nem para
        qualquer finalidade alheia ao agendamento.
      </p>

      <p>
        <strong>Inteligência artificial.</strong> A assistente usa um modelo de
        IA ({ai}) para conversar com o paciente. Para isso, os horários livres e
        os dados das consultas do próprio paciente que está conversando (nome,
        procedimento, telefone e horário) são enviados ao provedor de IA no
        momento da resposta. Os dados do Google não são usados para desenvolver,
        melhorar ou treinar modelos de IA, nem os nossos nem os de terceiros. O
        contrato do provedor de IA proíbe o uso dos dados enviados pela API para
        treinar ou ajustar modelos.
      </p>

      <p>
        <strong>Com quem compartilhamos.</strong> Não vendemos nem transferimos
        dados do Google a terceiros, como anunciantes ou corretores de dados. Os
        dados passam apenas pelos prestadores que fazem o serviço funcionar, sob
        contrato e só para isso: o provedor de IA ({ai}), como descrito acima;
        Supabase (banco de dados) e Vercel (hospedagem); e a Meta (WhatsApp),
        que entrega ao paciente as mensagens sobre a consulta dele. Também
        poderemos divulgar dados se a lei ou uma ordem judicial exigir.
      </p>

      <p>
        <strong>Como protegemos.</strong> Toda comunicação usa conexão
        criptografada (HTTPS/TLS). O token de acesso ao Google fica em um cofre
        criptografado no banco de dados e nunca é mostrado no painel. Os dados
        de cada clínica ficam isolados por regras de acesso no próprio banco, e
        só a equipe da clínica conectada vê as próprias consultas. O acesso
        técnico da nossa equipe é restrito e registrado.
      </p>

      <p>
        <strong>Por quanto tempo guardamos e como excluir.</strong> O token de
        acesso fica guardado enquanto a conta do Google estiver conectada. Uma
        cópia de cada consulta (nome, procedimento, telefone, profissional,
        horário e identificador do evento) é guardada para enviar o lembrete e é
        apagada automaticamente 30 dias depois da data da consulta. Ao
        desconectar a conta no painel, revogamos a autorização no Google e
        apagamos o token, o e-mail da conta e a escolha de agendas na hora. A
        clínica também pode revogar o acesso em{" "}
        <a
          href="https://myaccount.google.com/permissions"
          className={link}
          target="_blank"
          rel="noopener"
        >
          myaccount.google.com/permissions
        </a>
        . Para pedir a exclusão de todos os dados, escreva para{" "}
        <a href={`mailto:${site.privacyEmail}`} className={link}>
          {site.privacyEmail}
        </a>
        ; atendemos em até 15 dias. Os eventos criados na agenda pertencem à
        clínica e continuam no Google Agenda dela.
      </p>

      <p>
        <strong>Uso Limitado.</strong> O uso e a transferência, para qualquer
        outro aplicativo, de informações recebidas das APIs do Google pela{" "}
        {site.name} seguem a{" "}
        <a href={POLICY_URL} className={link}>
          Política de Dados do Usuário dos Serviços de API do Google
        </a>
        , incluindo os requisitos de Uso Limitado.
      </p>

      <h3 className="mt-8 font-display text-xl font-semibold" lang="en">
        Google user data (English)
      </h3>
      <div lang="en">
        <p>
          Connecting Google Calendar is optional and is done by the clinic
          itself in the dashboard (Agenda &gt; Google Agenda &gt; Conectar). It
          lets the {site.name} assistant check free time slots and book, look up
          and cancel patient appointments on the calendar the clinic chooses.
        </p>
        <p>
          <strong>Data accessed.</strong> Only for the Google account the clinic
          connects: (a) the account email address, to show which account is
          connected; (b) the list of calendars the account can add events to (ID
          and name), so the clinic can pick each professional&apos;s calendar;
          (c) free/busy information of the chosen calendars, without event
          details, to offer free slots; and (d) on the chosen calendars, patient
          appointment events: title (procedure and patient name), the phone
          number written in the description, start time and event ID. Events
          without a patient phone number, such as meetings or blocked time, are
          ignored. We do not access any other Google product (Gmail, Drive,
          Contacts) or calendars the clinic did not choose, and we do not create
          aggregated or anonymized data from Google user data.
        </p>
        <p>
          <strong>Data use.</strong> Only to provide user-facing scheduling
          features: showing free slots to the patient, creating the event for a
          booked appointment, finding a patient&apos;s appointments when they
          ask to confirm or cancel, cancelling the event at their request, and
          sending the appointment reminder over WhatsApp. Google user data is
          never used for advertising, user profiling, credit or lending
          decisions, or any purpose unrelated to scheduling.
        </p>
        <p>
          <strong>AI/ML.</strong> The assistant uses an AI model ({ai}) to talk
          to the patient. Free slots and the appointments of the patient who is
          chatting (name, procedure, phone and time) are sent to the AI provider
          only to generate that reply. Google user data is not used to develop,
          improve or train AI/ML models, ours or anyone else&apos;s. Our AI
          provider&apos;s services agreement prohibits it from using API inputs
          or outputs to train or fine-tune any model.
        </p>
        <p>
          <strong>Data sharing.</strong> We do not sell Google user data or
          transfer it to third parties such as advertisers or data brokers. It
          is only processed by the service providers needed to run the feature,
          under contract and for that purpose only: the AI provider ({ai}) as
          described above, Supabase (database), Vercel (hosting) and Meta
          (WhatsApp), which delivers appointment messages to the patient. We may
          also disclose data when required by law.
        </p>
        <p>
          <strong>Data protection.</strong> All traffic is encrypted in transit
          (HTTPS/TLS). The Google OAuth token is stored in an encrypted vault in
          our database and is never shown in the dashboard. Each clinic&apos;s
          data is isolated by row-level access rules, so only the connected
          clinic&apos;s staff can see its appointments. Technical access by our
          team is restricted and logged.
        </p>
        <p>
          <strong>Retention and deletion.</strong> The OAuth token is kept while
          the Google account is connected. A copy of each appointment (name,
          procedure, phone, professional, time and event ID) is kept to send the
          reminder and is deleted automatically 30 days after the appointment
          date. When the clinic disconnects the account in the dashboard, we
          revoke the authorization with Google and immediately delete the token,
          the account email and the calendar selection. The clinic can also
          revoke access at myaccount.google.com/permissions. To request deletion
          of all data, email {site.privacyEmail}; we respond within 15 days.
          Events created on the calendar belong to the clinic and remain in its
          Google Calendar.
        </p>
        <p>
          <strong>Limited Use.</strong> {site.name}&apos;s use and transfer to
          any other app of information received from Google APIs will adhere to
          the{" "}
          <a href={POLICY_URL} className={link}>
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </div>
    </section>
  );
}
