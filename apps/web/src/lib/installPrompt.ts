const DISMISSED_KEY = "dr-axon-install-banner-dismissed";

export function wasInstallBannerDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissInstallBanner(): void {
  try {
    localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // ver nota en welcomeSeen.ts — sin localStorage, el banner puede volver
    // a aparecer; no es grave.
  }
}

/** Chrome en Android corre como PWA "standalone" al estar instalada; Safari/iOS usa su propio esquema. */
export function isRunningInstalled(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * iOS/Safari nunca dispara `beforeinstallprompt` (Apple no expone esa API) —
 * sniffing de user agent es la única forma de detectarlo para mostrarle en
 * cambio instrucciones manuales ("Compartir → Agregar a pantalla de
 * inicio") en vez de un botón que ahí nunca funcionaría.
 */
export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}
