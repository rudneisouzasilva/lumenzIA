import { Suspense } from "react";
import type { Metadata } from "next";

import { AuthHeading, FormSkeleton } from "@/components/auth/auth-heading";

import { SecondFactorForm } from "./second-factor-form";

export const metadata: Metadata = {
  title: "Verificação em duas etapas",
  robots: { index: false },
};

/**
 * Verificação em duas etapas da equipe LumenzIA. O /admin só abre depois do código do app
 * autenticador (o banco exige a sessão confirmada; migração 0047). Na primeira vez, a pessoa
 * cadastra o app lendo o QR code.
 */
export default function SecondFactorPage() {
  return (
    <>
      <AuthHeading
        title="Verificação em duas etapas"
        description="Para entrar na área da equipe LumenzIA, além da senha é preciso o código de 6 dígitos do app autenticador do seu celular."
      />
      <Suspense fallback={<FormSkeleton fields={1} />}>
        <SecondFactorForm />
      </Suspense>
    </>
  );
}
