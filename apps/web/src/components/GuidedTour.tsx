import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { hasSeenTour, markTourSeen } from "../lib/tours";

export type TourStep = {
  /** Busca `[data-tour="<target>"]` en el DOM — poné ese atributo en el elemento real que querés señalar. */
  target: string;
  title: string;
  body: string;
};

const TOOLTIP_WIDTH = 288;
const SPACING = 12;

/**
 * Tour de "globos" reutilizable para cualquier sección (pedido: que la
 * persona se sienta guiada en Hábitos y, después, en el resto de las
 * secciones) — un componente genérico en vez de repetir la lógica de
 * posicionamiento/backdrop en cada página. Se monta una vez por página/
 * formulario con sus propios `tourId` y `steps`; arranca solo la primera vez
 * (ver lib/tours.ts), y se puede volver a disparar con `forceStart` (ver
 * TourHelpButton, que la página remonta con una `key` distinta para forzar
 * el reinicio en vez de inventar un segundo mecanismo de control).
 *
 * `createPortal` a <body> a propósito: así el overlay (`position: fixed`)
 * nunca queda atrapado por un ancestro con `transform` (common gotcha de
 * CSS) sin importar en qué parte del árbol se monte esta sección.
 */
export function GuidedTour({ tourId, steps, forceStart = false }: { tourId: string; steps: TourStep[]; forceStart?: boolean }) {
  const [stepIndex, setStepIndex] = useState<number | null>(() => (forceStart || !hasSeenTour(tourId) ? 0 : null));
  const [rect, setRect] = useState<DOMRect | null>(null);

  const step = stepIndex !== null ? steps[stepIndex] : null;

  useEffect(() => {
    if (!step) return;

    function updateRect() {
      const el = document.querySelector(`[data-tour="${step!.target}"]`);
      if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
      setRect(el ? el.getBoundingClientRect() : null);
    }
    updateRect();

    // El intervalo (no solo resize/scroll) cubre el caso del primer paso de
    // un tour de formulario: el campo puede todavía no existir en el DOM el
    // instante en que se monta (ej. recién se abrió un panel con su propia
    // animación de entrada) — sin esto, ese paso se saltearía en silencio.
    const id = window.setInterval(updateRect, 250);
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [step]);

  function finish() {
    markTourSeen(tourId);
    setStepIndex(null);
  }

  function goNext() {
    if (stepIndex === null) return;
    if (stepIndex + 1 >= steps.length) finish();
    else setStepIndex(stepIndex + 1);
  }

  function goBack() {
    if (stepIndex === null || stepIndex === 0) return;
    setStepIndex(stepIndex - 1);
  }

  if (!step || !rect) return null;

  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const estimatedTooltipHeight = 170;
  const placeBelow = rect.bottom + SPACING + estimatedTooltipHeight < viewportH;
  const top = placeBelow ? rect.bottom + SPACING : Math.max(SPACING, rect.top - SPACING - estimatedTooltipHeight);
  const left = Math.min(Math.max(SPACING, rect.left), viewportW - TOOLTIP_WIDTH - SPACING);

  return createPortal(
    <div className="fixed inset-0" style={{ zIndex: 100 }}>
      <div
        className="absolute inset-0"
        style={{ background: "rgba(2,4,12,.6)" }}
        onClick={goNext}
        role="presentation"
      />
      <div
        className="pointer-events-none absolute rounded-xl transition-all duration-200"
        style={{
          top: rect.top - 6,
          left: rect.left - 6,
          width: rect.width + 12,
          height: rect.height + 12,
          boxShadow: "0 0 0 3px var(--accent), 0 0 32px 4px var(--accent)",
        }}
      />
      <div
        role="dialog"
        aria-label={step.title}
        className="absolute flex flex-col gap-2.5 rounded-xl border p-4 text-sm shadow-2xl"
        style={{ top, left, width: TOOLTIP_WIDTH, background: "var(--surface)", borderColor: "var(--border)", color: "var(--text)" }}
      >
        <span className="text-xs font-semibold" style={{ color: "var(--text-2)" }}>
          {stepIndex! + 1} de {steps.length}
        </span>
        <h3 className="font-semibold">{step.title}</h3>
        <p style={{ color: "var(--text-2)" }}>{step.body}</p>
        <div className="mt-1 flex items-center justify-between">
          <button type="button" onClick={finish} className="text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Saltar
          </button>
          <div className="flex gap-2">
            {stepIndex! > 0 && (
              <button
                type="button"
                onClick={goBack}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={{ borderColor: "var(--border)", color: "var(--text)" }}
              >
                Atrás
              </button>
            )}
            <button
              type="button"
              onClick={goNext}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{ background: "var(--accent)", color: "var(--bg)" }}
            >
              {stepIndex! + 1 >= steps.length ? "Entendido" : "Siguiente"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
