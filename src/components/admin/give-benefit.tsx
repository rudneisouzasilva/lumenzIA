"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { GrantForm } from "@/components/admin/access-grants";
import { CouponForm } from "@/components/admin/coupons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Um lugar só para dar algo grátis ou com desconto. Escolhe-se como entregar:
 *  - Para uma clínica: a cortesia entra na hora na clínica escolhida (aba Cortesias);
 *  - Por código ou link: um cupom (desconto ou cortesia) que a própria clínica digita.
 */
export function GiveBenefit({
  direct,
  coupon,
}: {
  /** Sem a aba Cortesias: null (a pessoa usa "Liberar dias" na aba Vendas, dentro da margem). */
  direct: ComponentProps<typeof GrantForm> | null;
  /** Sem a aba Vendas: null. */
  coupon: ComponentProps<typeof CouponForm> | null;
}) {
  const first = direct ? "clinica" : "codigo";
  return (
    <Tabs defaultValue={first}>
      <TabsList aria-label="Como entregar">
        <TabsTrigger value="clinica">Para uma clínica</TabsTrigger>
        <TabsTrigger value="codigo">Por código ou link</TabsTrigger>
      </TabsList>
      <TabsContent value="clinica" className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          A cortesia entra na hora na clínica escolhida. Se ela já tem uma em
          vigor, o plano e o fim são ajustados, contando a partir de hoje.
        </p>
        {direct ? (
          <GrantForm {...direct} />
        ) : (
          <p className="rounded-xl border p-4 text-sm">
            Para dar dias grátis ou desconto a uma clínica, use{" "}
            <strong>Desconto</strong> ou <strong>Liberar dias</strong> na linha
            dela, na{" "}
            <Link
              href="/admin/vendas"
              className="font-medium text-primary underline underline-offset-4"
            >
              aba Vendas
            </Link>
            . Dentro da sua margem vale na hora; acima, vai para a aprovação do
            dono.
          </p>
        )}
      </TabsContent>
      <TabsContent value="codigo" className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          Cada cupom tem um link pronto para mandar: a clínica cria a conta com
          o cupom já aplicado. Quem cria o cupom fica como responsável e, quando
          a clínica paga, como quem vendeu.
        </p>
        {coupon ? (
          <CouponForm {...coupon} />
        ) : (
          <p className="rounded-xl border p-4 text-sm">
            Criar cupons é da aba Vendas. Peça ao dono para liberar essa aba em
            Quem acessa.
          </p>
        )}
      </TabsContent>
    </Tabs>
  );
}
