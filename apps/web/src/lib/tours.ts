// Mismo patrón que welcomeSeen.ts: aislado en su propio módulo para que
// GuidedTour.tsx (lee/escribe) y cualquier página (solo necesita saber si ya
// se vio) no dependan una de la otra.
const PREFIX = "dr-axon-tour-seen-";

export function hasSeenTour(tourId: string): boolean {
  try {
    return localStorage.getItem(PREFIX + tourId) === "1";
  } catch {
    // Si localStorage no está disponible, asumimos "ya visto" — a
    // diferencia de welcomeSeen.ts (donde no importa repetir un banner
    // diario), acá lo peor que puede pasar si fallamos para el otro lado es
    // mostrar el tour en cada carga de página, bastante más molesto.
    return true;
  }
}

export function markTourSeen(tourId: string): void {
  try {
    localStorage.setItem(PREFIX + tourId, "1");
  } catch {
    // ver nota arriba
  }
}
