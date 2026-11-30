"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import { FormAlert } from "@/components/auth/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeNextPath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/client";

type State =
  | { step: "loading" }
  | { step: "verify"; factorId: string }
  | { step: "enroll"; factorId: string; qr: string; secret: string }
  | { step: "error"; message: string };

const FRIENDLY_NAME = "LumenzIA";

/**
 * Pede o código do app autenticador (Google Authenticator, Microsoft Authenticator, 1Password...).
 * Quem ainda não tem o app cadastrado vê o QR code primeiro; o cadastro só vale depois do
 * primeiro código certo.
 */
export function SecondFactorForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"), "/admin");
  const [state, setState] = useState<State>({ step: "loading" });
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: aal } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === "aal2") {
        router.replace(next);
        return;
      }
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        if (!cancelled)
          setState({
            step: "error",
            message: "Não foi possível abrir a verificação. Entre de novo.",
          });
        return;
      }
      const verified = data.totp[0];
      if (verified) {
        if (!cancelled) setState({ step: "verify", factorId: verified.id });
        return;
      }
      // Um cadastro que ficou pela metade (QR lido sem confirmar o código) atrapalha o novo.
      for (const f of data.all) {
        if (f.factor_type === "totp" && f.status === "unverified")
          await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const enrolled = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: FRIENDLY_NAME,
        issuer: "LumenzIA",
      });
      if (cancelled) return;
      if (enrolled.error) {
        console.error("[2fa] cadastrar:", enrolled.error.message);
        setState({
          step: "error",
          message:
            "Não foi possível começar o cadastro do app autenticador. Tente de novo em instantes.",
        });
        return;
      }
      setState({
        step: "enroll",
        factorId: enrolled.data.id,
        qr: enrolled.data.totp.qr_code,
        secret: enrolled.data.totp.secret,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [next, router]);

  const submit = (factorId: string) =>
    startTransition(async () => {
      setError(null);
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: code.trim(),
      });
      if (error) {
        setError(
          "Código incorreto ou vencido. Confira se o horário do celular está certo e use o código que aparece agora.",
        );
        return;
      }
      router.replace(next);
      router.refresh();
    });

  if (state.step === "loading") {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Preparando a verificação…
      </div>
    );
  }
  if (state.step === "error") return <FormAlert message={state.message} />;

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (/^\d{6}$/.test(code.trim())) submit(state.factorId);
        else setError("Digite os 6 números do app autenticador.");
      }}
    >
      {state.step === "enroll" && (
        <div className="grid gap-3 rounded-xl border p-4 text-sm">
          <p>
            <strong className="font-medium">Primeira vez:</strong> instale um
            app autenticador no celular (Google Authenticator ou Microsoft
            Authenticator, por exemplo), toque em “adicionar” e leia este QR
            code.
          </p>
          {/* QR code em SVG gerado pelo Supabase (data URI). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={state.qr}
            alt="QR code para cadastrar o app autenticador"
            className="mx-auto size-48 rounded-lg bg-white p-2"
          />
          <p className="text-muted-foreground">
            Não consegue ler? Digite esta chave no app:{" "}
            <code className="font-mono break-all text-foreground">
              {state.secret}
            </code>
          </p>
        </div>
      )}
      <FormAlert message={error} />
      <div className="grid gap-2">
        <Label htmlFor="mfa-code">Código de 6 dígitos</Label>
        <Input
          id="mfa-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          autoFocus
        />
      </div>
      <Button type="submit" size="lg" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Confirmar
      </Button>
    </form>
  );
}
