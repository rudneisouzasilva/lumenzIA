"use client";

import { useEffect } from "react";

type InstallPrompt = Event & { prompt: () => Promise<void> };

declare global {
  interface Window {
    /** Guardado aqui: o navegador avisa uma vez só, às vezes antes da tela de conta abrir. */
    lumenziaInstall?: InstallPrompt | null;
  }
}

/** Registra o service worker do painel (avisos e instalação como app). Não desenha nada. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.lumenziaInstall = e as InstallPrompt;
      window.dispatchEvent(new Event("lumenzia-install"));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  return null;
}
