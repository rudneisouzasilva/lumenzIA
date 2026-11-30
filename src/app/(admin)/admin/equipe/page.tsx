import { Suspense } from "react";
import type { Metadata } from "next";
import { UserCog } from "lucide-react";

import {
  AddTeamMemberForm,
  TeamList,
  type TeamMember,
} from "@/components/admin/admin-team";
import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import { getAdminContext } from "@/lib/admin/context";

export const metadata: Metadata = { title: "Quem acessa" };

export default function AdminTeamPage() {
  return (
    <>
      <PageHeader
        icon={UserCog}
        title="Quem acessa o admin"
        description="Dê acesso ao painel da equipe para outras pessoas e escolha quais abas cada uma pode abrir. Quem não tem a aba não vê no menu nem consegue abrir pelo endereço: o próprio banco de dados barra. Só você mexe nesta tela."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Team />
      </Suspense>
    </>
  );
}

async function Team() {
  const { supabase, user } = await getAdminContext("equipe");
  const { data, error } = await supabase.rpc("admin_team");
  if (error) throw new Error(error.message);

  const members: TeamMember[] = (data ?? []).map((m) => ({
    id: m.user_id,
    name: m.full_name,
    email: m.email,
    areas: m.admin_areas,
    isOwner: m.is_owner,
    isMe: m.user_id === user.id,
    pending: m.invited_pending,
    lastSignIn: m.last_sign_in_at,
  }));

  return (
    <div className="grid gap-6">
      <PanelCard
        title="Dar acesso"
        description="Vale na hora. Para mudar depois, use “Mudar abas” na lista abaixo."
      >
        <AddTeamMemberForm />
      </PanelCard>
      <PanelCard title="Quem entra no admin">
        <TeamList members={members} />
      </PanelCard>
    </div>
  );
}
