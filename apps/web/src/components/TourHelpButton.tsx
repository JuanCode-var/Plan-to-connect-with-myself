/** Botón "?" para volver a ver el tour de una sección cuando ya se vio una vez — ver GuidedTour.tsx. */
export function TourHelpButton({ onClick, label = "Ver guía" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold"
      style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
    >
      <span
        className="flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold"
        style={{ background: "var(--accent)", color: "var(--bg)" }}
        aria-hidden
      >
        ?
      </span>
      {label}
    </button>
  );
}
