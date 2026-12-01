"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, TicketPercent } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { redeemCoupon } from "./actions";

/** "Tem um cupom?": acesso liberado entra na hora; desconto aparece nos planos. */
export function CouponBox({ initialCode }: { initialCode: string | null }) {
  const [code, setCode] = useState(initialCode ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border border-dashed bg-card/60 p-4 sm:flex-row sm:items-center"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await redeemCoupon(code);
          if (!result.ok) toast.error(result.error);
          else {
            toast.success(result.message ?? "Cupom aplicado.");
            router.refresh();
          }
        });
      }}
    >
      <label
        htmlFor="cupom"
        className="flex items-center gap-2 text-sm font-medium"
      >
        <TicketPercent className="size-5 text-primary" />
        {initialCode ? "Você tem um cupom" : "Tem um cupom?"}
      </label>
      <Input
        id="cupom"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="CÓDIGO"
        maxLength={30}
        className="sm:max-w-48"
        autoComplete="off"
      />
      <Button
        type="submit"
        variant="outline"
        disabled={pending || code.trim().length < 3}
      >
        {pending && <Loader2 className="animate-spin" />}
        Aplicar cupom
      </Button>
    </form>
  );
}
