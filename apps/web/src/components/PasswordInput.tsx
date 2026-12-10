import { useState, type ClipboardEvent } from "react";

function EyeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <path d="M6.61 6.61A18.5 18.5 0 0 0 1 11s4 7 11 7a10.94 10.94 0 0 0 5.39-1.39" />
      <path d="M1 1l22 22" />
    </svg>
  );
}

/**
 * Input de contraseña con botón de mostrar/ocultar y sin copiar/pegar/cortar
 * (pedido explícito, ver ReportFindings/conversación: evita pegar algo sin
 * darse cuenta de qué se está escribiendo, y que la contraseña se copie
 * desde acá a otro lado por error). Drop-in para el <input type="password">
 * de Login/Register/ResetPassword — mismos tokens de color que ya usaban.
 */
export function PasswordInput({
  value,
  onChange,
  autoComplete,
  required,
  minLength,
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);

  function blockClipboard(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
  }

  return (
    <div className="relative">
      <input
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        className="w-full rounded-lg border p-2 pr-10"
        style={{ background: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onCopy={blockClipboard}
        onCut={blockClipboard}
        onPaste={blockClipboard}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        className="absolute top-1/2 right-2 -translate-y-1/2"
        style={{ color: "var(--text-2)" }}
      >
        {visible ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}
