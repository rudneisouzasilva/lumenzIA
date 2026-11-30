"use client";

import { useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, Download, Loader2, Share } from "lucide-react";
import { toast } from "sonner";

import {
  removePushSubscription,
  savePushSubscription,
} from "@/app/(painel)/painel/actions";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** A chave pública VAPID vem em base64url; o navegador quer os bytes. */
function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = {
  ready: boolean;
  supported: boolean;
  installed: boolean;
  ios: boolean;
  canInstall: boolean;
  subscribed: boolean;
  denied: boolean;
};

/**
 * Instalar o painel como app e receber avisos neste aparelho (paciente esperando a equipe). No
 * iPhone os avisos só funcionam com o app instalado pela tela de início.
 */
export function AppSetup({ publicKey }: { publicKey: string | null }) {
  const [s, setS] = useState<State>({
    ready: false,
    supported: false,
    installed: false,
    ios: false,
    canInstall: false,
    subscribed: false,
    denied: false,
  });
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const update = async () => {
      const supported =
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;
      let subscribed = false;
      if (supported) {
        const reg = await navigator.serviceWorker.getRegistration();
        subscribed = Boolean(await reg?.pushManager.getSubscription());
      }
      setS({
        ready: true,
        supported,
        installed: window.matchMedia("(display-mode: standalone)").matches,
        ios: /iphone|ipad|ipod/i.test(navigator.userAgent),
        canInstall: Boolean(window.lumenziaInstall),
        subscribed,
        denied: supported && Notification.permission === "denied",
      });
    };
    update();
    window.addEventListener("lumenzia-install", update);
    return () => window.removeEventListener("lumenzia-install", update);
  }, []);

  const install = async () => {
    const prompt = window.lumenziaInstall;
    if (!prompt) return;
    await prompt.prompt();
    window.lumenziaInstall = null;
    setS((v) => ({ ...v, canInstall: false }));
  };

  const enable = () =>
    startTransition(async () => {
      try {
        if (!publicKey) return;
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setS((v) => ({ ...v, denied: permission === "denied" }));
          toast.error("Os avisos não foram liberados neste aparelho.");
          return;
        }
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: keyBytes(publicKey),
          }));
        const result = await savePushSubscription(sub.toJSON());
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setS((v) => ({ ...v, subscribed: true }));
        toast.success(
          "Pronto! Este aparelho vai avisar quando um paciente precisar da equipe.",
        );
      } catch (e) {
        console.error(e);
        toast.error("Não foi possível ativar os avisos neste aparelho.");
      }
    });

  const disable = () =>
    startTransition(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setS((v) => ({ ...v, subscribed: false }));
      toast.success("Avisos desligados neste aparelho.");
    });

  if (!s.ready) return null;
  const needsInstallFirst = s.ios && !s.installed;

  return (
    <div className="space-y-5 text-sm">
      <PushTutorial ios={s.ios} />

      <div className="space-y-2">
        <p className="font-medium">Instalar o painel como app</p>
        {s.installed ? (
          <p className="text-muted-foreground">
            Você já está usando o app instalado.
          </p>
        ) : s.ios ? (
          <p className="flex flex-wrap items-center gap-1 text-muted-foreground">
            No iPhone, abra pelo Safari, toque em{" "}
            <Share className="inline size-4" aria-label="Compartilhar" /> e
            depois em “Adicionar à Tela de Início”.
          </p>
        ) : s.canInstall ? (
          <Button variant="outline" size="sm" onClick={install}>
            <Download />
            Instalar o app
          </Button>
        ) : (
          <p className="text-muted-foreground">
            No celular Android ou no computador, use o menu do navegador ›
            “Instalar app” ou “Adicionar à tela inicial”.
          </p>
        )}
      </div>

      <div className="space-y-2 border-t pt-5">
        <p className="font-medium">Avisos neste aparelho</p>
        <p className="text-muted-foreground">
          Uma notificação quando um paciente pede atendimento da equipe, quando
          o plano está acabando ou quando o WhatsApp, o Instagram ou a agenda
          desconectam, mesmo com o painel fechado. Sem dados do paciente na tela
          bloqueada.
        </p>
        {!publicKey ? (
          <p className="text-muted-foreground">
            Os avisos no aparelho ainda não estão disponíveis.
          </p>
        ) : !s.supported || needsInstallFirst ? (
          <p className="text-muted-foreground">
            {needsInstallFirst
              ? "No iPhone, instale o app primeiro (passo acima) e ative os avisos por ele."
              : "Este navegador não recebe avisos. Use o Chrome, o Edge ou o app instalado."}
          </p>
        ) : s.denied ? (
          <p className="text-amber-700 dark:text-amber-400">
            Os avisos foram bloqueados neste navegador. Libere nas permissões do
            site (cadeado ao lado do endereço) e tente de novo.
          </p>
        ) : s.subscribed ? (
          <Button
            variant="outline"
            size="sm"
            onClick={disable}
            disabled={pending}
          >
            {pending ? <Loader2 className="animate-spin" /> : <BellOff />}
            Desligar avisos neste aparelho
          </Button>
        ) : (
          <Button size="sm" onClick={enable} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <BellRing />}
            Ativar avisos neste aparelho
          </Button>
        )}
      </div>
    </div>
  );
}

const STEPS = {
  iphone: [
    "Abra o painel da LumenzIA pelo Safari (pelo Chrome do iPhone os avisos não funcionam).",
    "Toque no botão Compartilhar, o quadrado com a seta para cima, na barra de baixo.",
    "Role a lista e toque em “Adicionar à Tela de Início”, depois em “Adicionar”.",
    "Feche o Safari e abra o painel pelo ícone da LumenzIA que apareceu na tela de início.",
    "Entre em Minha conta e toque em “Ativar avisos neste aparelho”.",
    "Quando o iPhone perguntar, toque em “Permitir”.",
  ],
  android: [
    "Abra o painel da LumenzIA pelo Chrome.",
    "Toque nos três pontinhos, no canto de cima, e depois em “Instalar app” ou “Adicionar à tela inicial”.",
    "Abra o painel pelo ícone da LumenzIA que apareceu na tela inicial.",
    "Entre em Minha conta e toque em “Ativar avisos neste aparelho”.",
    "Quando o celular perguntar, toque em “Permitir”.",
  ],
} as const;

/**
 * Passo a passo para ligar os avisos no celular, com a aba do aparelho de quem está vendo já
 * aberta. Cada pessoa da equipe faz isso uma vez em cada aparelho.
 */
function PushTutorial({ ios }: { ios: boolean }) {
  return (
    <details className="group rounded-xl border bg-muted/30 p-4" open>
      <summary className="cursor-pointer font-medium select-none">
        Como receber os avisos no celular
      </summary>
      <p className="mt-2 text-muted-foreground">
        Faça uma vez em cada celular que vai receber os avisos. Leva menos de um
        minuto.
      </p>
      <Tabs defaultValue={ios ? "iphone" : "android"} className="mt-3">
        <TabsList>
          <TabsTrigger value="iphone">iPhone</TabsTrigger>
          <TabsTrigger value="android">Android</TabsTrigger>
        </TabsList>
        {(["iphone", "android"] as const).map((device) => (
          <TabsContent key={device} value={device}>
            <ol className="mt-2 space-y-2">
              {STEPS[device].map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">
              {device === "iphone"
                ? "Precisa do iOS 16.4 ou mais novo. Se os avisos não chegarem, veja em Ajustes › Notificações › LumenzIA se estão permitidos e se o modo Foco não está bloqueando."
                : "Se os avisos não chegarem, veja em Configurações › Apps › LumenzIA (ou Chrome) › Notificações se estão permitidos, e se a economia de bateria não está bloqueando."}
            </p>
          </TabsContent>
        ))}
      </Tabs>
    </details>
  );
}
