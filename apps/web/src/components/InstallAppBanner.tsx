import { useEffect, useState } from "react";
import { dismissInstallBanner, isIos, isRunningInstalled, wasInstallBannerDismissed } from "../lib/installPrompt";

// Evento no estándar (solo Chrome/Edge/Android) — TS no lo tiene tipado.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * Banner propio de "Descargá la app" en vez de depender de que la persona
 * encuentre la opción escondida en el menú del navegador (pedido explícito,
 * con referencia a cómo lo hace BetPlay) — Chrome no muestra esa opción de
 * forma visible por su cuenta, pero sí dispara el evento `beforeinstallprompt`
 * que podemos capturar para ofrecer nuestro propio botón, que al tocarlo
 * dispara el MISMO instalador nativo del navegador (no es un instalador
 * inventado, es la API real).
 *
 * iOS no dispara ese evento (Apple no lo expone) — ahí se muestran
 * instrucciones manuales en vez de un botón que nunca haría nada.
 */
export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(wasInstallBannerDismissed);
  const [showIosInstructions, setShowIosInstructions] = useState(false);
  const [installed, setInstalled] = useState(isRunningInstalled);

  useEffect(() => {
    function onBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }
    function onInstalled() {
      setInstalled(true);
      setDeferredPrompt(null);
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || dismissed) return null;
  // En iOS no hay evento que capturar — se ofrece igual, pero con
  // instrucciones en vez de un prompt real.
  if (!deferredPrompt && !isIos()) return null;

  function handleDismiss() {
    dismissInstallBanner();
    setDismissed(true);
  }

  async function handleInstallClick() {
    if (isIos()) {
      setShowIosInstructions(true);
      return;
    }
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setDeferredPrompt(null);
  }

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-8"
      style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
    >
      {showIosInstructions ? (
        <p className="m-0 text-sm font-semibold">
          Tocá el botón <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba) y después{" "}
          <strong>"Agregar a pantalla de inicio"</strong>.
        </p>
      ) : (
        <p className="m-0 text-sm font-semibold">Instalá Evolving Mind en tu celular para acceder más rápido.</p>
      )}
      <div className="flex shrink-0 items-center gap-3">
        {!showIosInstructions && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="rounded-lg px-4 py-1.5 text-sm font-bold"
            style={{ background: "var(--accent-ink)", color: "var(--accent)" }}
          >
            Descargar app
          </button>
        )}
        <button type="button" onClick={handleDismiss} aria-label="Cerrar" className="text-lg font-bold leading-none">
          ×
        </button>
      </div>
    </div>
  );
}
