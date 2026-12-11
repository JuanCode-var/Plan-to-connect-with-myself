import { Fragment, useEffect, useRef, useState } from "react";
import {
  HABIT_MOMENTS,
  HABIT_MOMENT_LABELS,
  HABIT_PRIORITY_COLORS,
  type HabitMoment,
  type LogStatus,
} from "../domain";
import { PriorityIcon } from "./PriorityIcon";
import { randomLibraryEntry, useLibrary } from "../api/library";
import { useSetLogStatus } from "../api/tracking";
import type { CycleLogs, HabitLog } from "../api/tracking";
import { useCompass } from "../api/compass";
import { useHabitsCatalog, type Habit } from "../api/habits";
import { useLearnings, useSuggestedLearning } from "../api/microActions";
import { ApplyLearningModal } from "./ApplyLearningModal";
import { HabitDetailPanel } from "./HabitDetailPanel";
import { markApplyLearningShownToday, wasApplyLearningShownToday } from "../lib/applyLearningTriggers";
import { buildPostponedMessage } from "../lib/compassMessages";
import { markMessageShownToday, wasMessageShownToday } from "../lib/compassTriggers";
import {
  calculateCompletionRate,
  isDateCountableForHabit,
  isDateLockedForHabit,
  toDateOnlyISO,
} from "../lib/completion";
import { calculateCurrentStreak } from "../lib/streak";
import { addDaysISO, todayISO } from "../lib/date";
import { showToast } from "../lib/toast";
import { firstName } from "../lib/greeting";
import { useAuth } from "../lib/useAuth";
import { LightningIcon } from "./LightningIcon";
import { AREA_OF_CATEGORY, BRAIN_AREA_COLOR, BRAIN_AREA_LABEL } from "./NeuralCore/brainTokens";
import { NEURAL_IMPULSE_POINTS, NEURAL_PRIORITY_COLORS, NEURAL_TEXT_SECONDARY } from "./NeuralCore/tokens";

type NaMenuState = { habitId: string; date: string; x: number; y: number } | null;

// ═══════════════ Vista móvil (mockups 19-19d) ═══════════════
// Reemplaza SOLO la tabla de escritorio en pantallas chicas — pedido
// explícito: el resto de /tracker (encabezado de la página, Cerebro
// Interactivo, controles de ciclo) queda sin tocar. Vive en este mismo
// archivo (no uno aparte) para reusar `effectiveStatus`/`handleToggle` tal
// cual, mismo criterio que CerebroWidget.tsx con su rama de escritorio y de
// celular.

const WEEKDAY_LETTERS = ["D", "L", "M", "M", "J", "V", "S"];
const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTH_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function formatHeaderDate(dateISO: string): string {
  const [year, month, day] = dateISO.split("-").map(Number);
  const d = new Date(year, month - 1, day);
  return `${WEEKDAY_SHORT[d.getDay()]} ${day} ${MONTH_SHORT[month - 1]}`;
}

/** Lunes (local, sin UTC) de la semana calendario que contiene `dateISO`. */
function mondayOfWeek(dateISO: string): string {
  const [year, month, day] = dateISO.split("-").map(Number);
  const weekday = new Date(year, month - 1, day).getDay(); // 0=domingo
  const deltaToMonday = weekday === 0 ? -6 : 1 - weekday;
  return addDaysISO(dateISO, deltaToMonday);
}

type ImpulseStats = { totalHabits: number; doneHabits: number; totalImpulses: number; earnedImpulses: number; percent: number };

function impulseStatsForDate(
  habits: Habit[],
  date: string,
  effectiveStatus: (habitId: string, date: string) => LogStatus,
): ImpulseStats {
  let totalHabits = 0;
  let doneHabits = 0;
  let totalImpulses = 0;
  let earnedImpulses = 0;
  for (const habit of habits) {
    if (!habit.active || !isDateCountableForHabit(habit, date)) continue;
    totalHabits += 1;
    const points = NEURAL_IMPULSE_POINTS[habit.priority];
    totalImpulses += points;
    if (effectiveStatus(habit.id, date) === "DONE") {
      doneHabits += 1;
      earnedImpulses += points;
    }
  }
  const percent = totalImpulses > 0 ? Math.round((earnedImpulses / totalImpulses) * 100) : 0;
  return { totalHabits, doneHabits, totalImpulses, earnedImpulses, percent };
}

const CORE_STATE_LEVELS = [
  { min: 100, label: "PLENO", color: "#FDE68A", glow: true },
  { min: 87, label: "FLOW", color: "#A78BFA", glow: true },
  { min: 58, label: "ENFOQUE", color: "#38BDF8", glow: false },
  { min: 29, label: "DESPERTAR", color: "#22D3EE", glow: false },
  { min: 0, label: "LATENTE", color: "#64748B", glow: false },
] as const;

function coreStateForPercent(percent: number) {
  return CORE_STATE_LEVELS.find((lvl) => percent >= lvl.min)!;
}

/** "Faltan X impulsos para Enfoque" — null al 100% (ahí va el mensaje fijo de "Núcleo pleno"). */
function nextStateMessage(stats: ImpulseStats): string | null {
  if (stats.percent >= 100) return null;
  const next = [...CORE_STATE_LEVELS].reverse().find((lvl) => lvl.min > stats.percent && lvl.min > 0);
  if (!next) return null;
  const neededImpulses = Math.ceil((next.min / 100) * stats.totalImpulses) - stats.earnedImpulses;
  const label = next.label === "DESPERTAR" ? "Despertar" : next.label === "ENFOQUE" ? "Enfoque" : next.label === "FLOW" ? "Flow" : "Pleno";
  return `Faltan ${Math.max(1, neededImpulses)} impulso${neededImpulses === 1 ? "" : "s"} para ${label}`;
}

function formatDayHeader(dateISO: string): string {
  const [, month, day] = dateISO.split("-");
  return `${day}/${month}`;
}

function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function buildLogLookup(logs: HabitLog[]): Map<string, LogStatus> {
  const map = new Map<string, LogStatus>();
  for (const log of logs) {
    map.set(`${log.habitId}|${toDateOnlyISO(log.date)}`, log.status);
  }
  return map;
}

export function TrackerMatrix({ cycleId, data }: { cycleId: string; data: CycleLogs }) {
  const { days, habits, logs } = data;
  const setLogStatus = useSetLogStatus(cycleId);
  const [naMenu, setNaMenu] = useState<NaMenuState>(null);
  const { user } = useAuth();
  const today = todayISO();
  const { data: quotes } = useLibrary("FRASE");
  const { data: compass } = useCompass();
  // Para saber, al marcar un hábito, si tiene un aprendizaje vinculado a
  // mano (ver handleToggle más abajo) — misma query que ya cachea
  // MicroActions.tsx, no pega de nuevo al server si ya está en caché.
  const { data: learnings } = useLearnings();

  // "¿Cómo lo aplicaste?" (Micro acciones): al marcar cumplido un hábito hoy
  // (Mental/Emocional, o cualquiera con aprendizaje vinculado a mano), se
  // consulta el aprendizaje sugerido para ESE hábito puntual —
  // `pendingApplyHabitId` solo se setea cuando corresponde preguntar
  // (dispara el fetch vía `enabled`), nunca para todos los hábitos a la vez.
  // `applyModal` se DERIVA en el render (no en un efecto): apenas la
  // consulta resuelve con un aprendizaje real, ya hay datos para
  // mostrar el modal — no hace falta un setState extra reaccionando a otro
  // setState.
  const [pendingApplyHabitId, setPendingApplyHabitId] = useState<string | undefined>(undefined);
  const { data: suggestedLearning, isSuccess: suggestedLearningReady } = useSuggestedLearning(pendingApplyHabitId);
  const pendingApplyHabit = habits.find((h) => h.id === pendingApplyHabitId);
  const applyModal =
    pendingApplyHabit && suggestedLearningReady && suggestedLearning
      ? { habitId: pendingApplyHabit.id, habitName: pendingApplyHabit.name, habitCategory: pendingApplyHabit.category, learning: suggestedLearning }
      : null;

  // Navegación entre días de la tabla (ver DAY_STEP_PX más abajo): antes solo
  // existía el scroll horizontal nativo, delgado y poco visible, para llegar
  // a la columna de "Hoy" en ciclos largos. Los botones ◀ Hoy ▶ dan una
  // alternativa grande y explícita para moverse; el scrollbar nativo (ahora
  // también más grueso y con el color de marca, ver .tracker-scroll en
  // index.css) sigue funcionando para quien prefiera arrastrar directo.
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const todayHeaderRef = useRef<HTMLTableCellElement | null>(null);

  useEffect(() => {
    todayHeaderRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [cycleId]);

  const DAY_STEP_PX = 7 * 46; // una semana de columnas (44px + bordes)

  function scrollByDays(direction: 1 | -1) {
    scrollContainerRef.current?.scrollBy({ left: direction * DAY_STEP_PX, behavior: "smooth" });
  }

  function scrollToToday() {
    todayHeaderRef.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }

  const lookup = buildLogLookup(logs);

  function effectiveStatus(habitId: string, date: string): LogStatus {
    return lookup.get(`${habitId}|${date}`) ?? "PENDING";
  }

  function handleToggle(habitId: string, date: string) {
    const current = effectiveStatus(habitId, date);
    const next: LogStatus = current === "DONE" ? "PENDING" : "DONE";
    setLogStatus.mutate({ habitId, date, status: next });

    // Frase motivacional (Biblioteca, sección FRASE) en cada hábito logrado
    // — no solo al cerrar el día. Al azar, independiente del toast de "día
    // completo" de abajo: ambos pueden apilarse (ToastHost soporta varios a
    // la vez) sin pisarse.
    if (next === "DONE") {
      const quote = randomLibraryEntry(quotes);
      if (quote) {
        showToast(`${quote.content}${quote.author ? ` — ${quote.author}` : ""}`, "quote");
      }
    }

    // A propósito SIN refuerzo de identidad al cumplir (etapa 3): ese
    // momento ya lo cubre la frase de la Biblioteca de arriba — pedido
    // explícito del usuario de no duplicar el mismo instante con dos
    // avisos. Los demás triggers de identidad (atrasado, "hoy no", racha
    // rota, 2-3 días fallados) siguen disparando normal.

    // Refuerzo positivo inmediato: si esta marca cierra TODOS los hábitos
    // contables de hoy, un toast celebra el cierre del día. Se calcula acá
    // (no en el servidor) porque solo importa para la fecha de hoy en la
    // sesión actual del usuario, no es un dato que haya que persistir.
    if (next === "DONE" && date === today) {
      const dayComplete = habits.every((h) => {
        if (!isDateCountableForHabit(h, date)) return true;
        if (h.id === habitId) return true;
        return effectiveStatus(h.id, date) === "DONE";
      });
      if (dayComplete) {
        showToast(
          user
            ? `¡Bien ahí, ${firstName(user.name)}! Cerraste todos tus hábitos de hoy.`
            : "Día completo. Cerraste todos tus hábitos de hoy.",
        );
      }
    }

    // "¿Cómo lo aplicaste?" (Micro acciones): solo para hoy. Dispara en dos
    // casos — (1) el hábito tiene un aprendizaje vinculado A MANO (cualquier
    // categoría, ver LearningForm.tsx/Learning.habitId), o (2) es Mental o
    // Emocional (comportamiento de siempre: sugerencia por área). El throttle
    // usa una key distinta para cada caso (ver applyLearningTriggers.ts):
    // por HÁBITO si está linkeado (cada hábito linkeado tiene su propio
    // aprendizaje, no "lo mismo" repetido) o por ÁREA si es la sugerencia
    // genérica (completar 3 hábitos Mental el mismo día no debe preguntar 3
    // veces lo mismo).
    if (next === "DONE" && date === today) {
      const habit = habits.find((h) => h.id === habitId);
      const hasLinkedLearning = (learnings ?? []).some((l) => !l.archived && l.habitId === habitId);
      const scopeKey = hasLinkedLearning ? `habit:${habitId}` : habit ? `area:${habit.category}` : undefined;
      if (
        habit &&
        scopeKey &&
        (hasLinkedLearning || habit.category === "MENTAL" || habit.category === "EMOCIONAL") &&
        !wasApplyLearningShownToday(scopeKey, today)
      ) {
        // Se marca el throttle ACÁ, no cuando el modal termina de resolver
        // (puede no haber aprendizaje sugerido y nunca llegar a abrirse) —
        // el límite es sobre el intento de preguntar, no sobre si había algo
        // que mostrar.
        markApplyLearningShownToday(scopeKey, today);
        setPendingApplyHabitId(habitId);
      }
    }
  }

  function handleSetNA(habitId: string, date: string) {
    setLogStatus.mutate({ habitId, date, status: "NA" });
    setNaMenu(null);

    // "Hoy no" (etapa 3 de Mi Brújula): mismo criterio de hoy/tope/apagado
    // que el refuerzo de "cumplido" de arriba.
    if (date === today && compass?.messagesEnabled) {
      const habit = habits.find((h) => h.id === habitId);
      if (habit?.identityMessagesEnabled && !wasMessageShownToday(habitId, today)) {
        const linked = compass.identities.find((i) => i.id === habit.identityId);
        markMessageShownToday(habitId, today);
        showToast(buildPostponedMessage(linked, habit.minimalVersion), "identity");
      }
    }
  }

  // % por hábito (fila) y por día (columna), recalculados en cada render a
  // partir de los datos ya cacheados (sin esperar refetch del servidor).
  const habitRates = new Map<string, number>();
  for (const habit of habits) {
    const statuses: LogStatus[] = [];
    for (const date of days) {
      if (!isDateCountableForHabit(habit, date)) continue;
      statuses.push(effectiveStatus(habit.id, date));
    }
    habitRates.set(habit.id, calculateCompletionRate(statuses));
  }

  const dayRates = new Map<string, number>();
  for (const date of days) {
    const statuses: LogStatus[] = [];
    for (const habit of habits) {
      if (!isDateCountableForHabit(habit, date)) continue;
      statuses.push(effectiveStatus(habit.id, date));
    }
    dayRates.set(date, calculateCompletionRate(statuses));
  }

  // ───── Vista móvil (mockups 19-19d) ─────
  const [selectedDate, setSelectedDate] = useState(today);
  const [collapsedMoments, setCollapsedMoments] = useState<Partial<Record<HabitMoment, boolean>>>({});
  const [detailHabitId, setDetailHabitId] = useState<string | null>(null);
  // Mismo catálogo que /habits (ver HabitDetailPanel.tsx, que necesita
  // CatalogHabit — percent/stage/last30 — no el Habit más simple que ya
  // trae CycleLogs). Si la persona ya visitó Hábitos esta sesión, React
  // Query sirve esto de caché, sin pedirlo de nuevo.
  const { data: catalogHabits } = useHabitsCatalog();
  const detailCatalogHabit = detailHabitId ? catalogHabits?.find((h) => h.id === detailHabitId) : undefined;

  const monday = mondayOfWeek(selectedDate);
  const weekDates = Array.from({ length: 7 }, (_, i) => addDaysISO(monday, i));
  const neuralStats = impulseStatsForDate(habits, selectedDate, effectiveStatus);
  const coreState = coreStateForPercent(neuralStats.percent);
  const stateMessage = nextStateMessage(neuralStats);

  const momentGroups = HABIT_MOMENTS.map((moment) => {
    const momentHabits = habits
      .filter((h) => h.active && h.moment === moment && isDateCountableForHabit(h, selectedDate))
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const doneCount = momentHabits.filter((h) => effectiveStatus(h.id, selectedDate) === "DONE").length;
    return { moment, habits: momentHabits, doneCount, isComplete: momentHabits.length > 0 && doneCount === momentHabits.length };
  }).filter((g) => g.habits.length > 0);

  // Plegado automático 0,9s después de completar un grupo (se puede volver a
  // abrir a mano) — comparado contra la vuelta anterior vía una key simple
  // (no el objeto entero, que es nuevo en cada render) para no reprogramar
  // el timeout en cada tecla/toggle que no cambia el patrón de completos.
  const completionKey = momentGroups.map((g) => (g.isComplete ? "1" : "0")).join("");
  const previousCompletionKey = useRef("");
  useEffect(() => {
    const timers: number[] = [];
    momentGroups.forEach((g, i) => {
      const wasComplete = previousCompletionKey.current[i] === "1";
      if (g.isComplete && !wasComplete) {
        const t = window.setTimeout(() => {
          setCollapsedMoments((prev) => ({ ...prev, [g.moment]: true }));
        }, 900);
        timers.push(t);
      }
    });
    previousCompletionKey.current = completionKey;
    return () => timers.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completionKey]);

  // Pulso de escala del anillo (0,6s) cada vez que cambian los impulsos
  // ganados del día seleccionado — se salta el primer render (no es un
  // "logro" recién llegar a la pantalla, solo al marcar algo).
  const [ringPulsing, setRingPulsing] = useState(false);
  const previousEarnedRef = useRef<number | null>(null);
  useEffect(() => {
    if (previousEarnedRef.current !== null && previousEarnedRef.current !== neuralStats.earnedImpulses) {
      setRingPulsing(true);
      const t = window.setTimeout(() => setRingPulsing(false), 600);
      previousEarnedRef.current = neuralStats.earnedImpulses;
      return () => window.clearTimeout(t);
    }
    previousEarnedRef.current = neuralStats.earnedImpulses;
  }, [neuralStats.earnedImpulses]);

  function handleToggleMobile(habitId: string) {
    const wasDone = effectiveStatus(habitId, selectedDate) === "DONE";
    handleToggle(habitId, selectedDate);
    if (!wasDone && "vibrate" in navigator) {
      try {
        navigator.vibrate(10);
      } catch {
        // Algunos navegadores lo bloquean según el contexto (ej. sin
        // interacción reciente) — no es grave si no vibra.
      }
    }
  }

  return (
    // `key={cycleId}` fuerza un remount (y por lo tanto la animación de
    // entrada) cada vez que se cambia de ciclo con CycleSelector — sin esto,
    // React reconciliaría el mismo <div> y la tabla cambiaría de contenido
    // de golpe en vez de sentirse como una vista nueva.
    <div key={cycleId} className="panel-card-in relative">
      {/* Escritorio: tabla original, sin cambios (pedido explícito: "solo
          la tabla de los hábitos es lo que vamos a cambiar [en celular]"). */}
      <div className="hidden md:block">
      <div className="mb-2 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => scrollByDays(-1)}
          aria-label="Ver días anteriores"
          title="Días anteriores"
          className="flex h-8 w-8 items-center justify-center rounded-full text-base font-bold transition-transform hover:scale-105 active:scale-95"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          ‹
        </button>
        <button
          type="button"
          onClick={scrollToToday}
          className="rounded-full px-3 py-1.5 text-xs font-semibold transition-transform hover:scale-105 active:scale-95"
          style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
        >
          Hoy
        </button>
        <button
          type="button"
          onClick={() => scrollByDays(1)}
          aria-label="Ver días siguientes"
          title="Días siguientes"
          className="flex h-8 w-8 items-center justify-center rounded-full text-base font-bold transition-transform hover:scale-105 active:scale-95"
          style={{ background: "var(--accent)", color: "var(--accent-ink)" }}
        >
          ›
        </button>
      </div>
      <div
        ref={scrollContainerRef}
        className="tracker-scroll overflow-x-auto rounded-xl border"
        style={{ borderColor: "var(--border)" }}
      >
        <table className="w-max border-collapse text-sm">
          <thead>
            <tr>
              <th
                // Más angosta en celular (pedido explícito: comía demasiado
                // ancho de pantalla, dejando muy pocos días visibles para
                // tachar) — en escritorio sobra espacio de sobra para el
                // ancho completo.
                className="sticky left-0 z-20 w-[120px] min-w-[120px] border-b p-2 text-left sm:w-[180px] sm:min-w-[180px]"
                style={{ background: "var(--surface-solid, var(--surface))", borderColor: "var(--border)", color: "var(--text)" }}
              >
                Hábito
              </th>
              {days.map((date) => {
                const isToday = date === today;
                const isClosed = date < today;
                return (
                  <th
                    key={date}
                    ref={isToday ? todayHeaderRef : undefined}
                    // Más ancha en celular (pedido explícito: el botón de
                    // tachar quedaba demasiado apretado para tocarlo bien)
                    // — en escritorio se mantiene compacta para ver más
                    // días a la vez con el mouse, que sí apunta preciso.
                    className="min-w-[52px] border-b p-1 text-center text-xs font-normal sm:min-w-[44px]"
                    style={{
                      background: "var(--surface)",
                      borderColor: "var(--border)",
                      color: isToday ? "var(--text)" : "var(--text-2)",
                      // "Hoy" se marca con un anillo neutro (var(--text)), no
                      // con --accent: ese color ya se usa para el estado de
                      // ánimo general de la app (CTA, "Hoy" del saludo), no
                      // hace falta reutilizarlo también acá.
                      boxShadow: isToday ? "inset 0 0 0 2px var(--text)" : undefined,
                    }}
                  >
                    <div
                      className="font-mono-num flex items-center justify-center gap-0.5 font-semibold"
                      style={{ color: "var(--text)" }}
                      title={isClosed ? "Día cerrado: ya no se puede modificar" : undefined}
                    >
                      {isToday ? "Hoy" : formatDayHeader(date)}
                      {isClosed && (
                        <span className="text-[10px] opacity-60" aria-hidden>
                          🔒
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
              <th
                className="sticky right-0 z-20 min-w-[56px] border-b p-2 text-center text-xs"
                style={{ background: "var(--surface-solid, var(--surface))", borderColor: "var(--border)", color: "var(--text)" }}
              >
                %
              </th>
            </tr>
          </thead>
          <tbody>
            {HABIT_MOMENTS.map((moment: HabitMoment) => {
              const habitsForMoment = habits.filter((h) => h.moment === moment);
              if (habitsForMoment.length === 0) return null;

              return (
                <Fragment key={moment}>
                  <tr>
                    <td
                      colSpan={days.length + 2}
                      className="sticky left-0 px-2 py-1 text-xs font-semibold tracking-wide uppercase"
                      style={{ background: "var(--border-solid, var(--border))", color: "var(--text-2)" }}
                    >
                      {HABIT_MOMENT_LABELS[moment]}
                    </td>
                  </tr>
                  {habitsForMoment.map((habit) => {
                    // El fondo de fila es siempre neutro: el color fuerte se
                    // reserva para el estado cumplido/pendiente de cada
                    // celda, no para la prioridad del hábito (esa se lee con
                    // el ícono de PriorityIcon, no con hue).
                    const priorityLevel = habit.priority;
                    const streak = calculateCurrentStreak(habit, days, effectiveStatus, today);
                    return (
                      <tr key={habit.id}>
                        <td
                          className="sticky left-0 z-10 w-[120px] min-w-[120px] border-b p-2 font-medium sm:w-[180px] sm:min-w-[180px]"
                          style={{
                            background: "var(--surface-solid, var(--surface))",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                          title={habit.specification}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span style={{ color: HABIT_PRIORITY_COLORS[priorityLevel] }} aria-hidden>
                              <PriorityIcon level={priorityLevel} />
                            </span>
                            <span className="min-w-0 truncate">{habit.name}</span>
                            {/* Racha visible desde 2 días: por debajo de eso
                                todavía no es una racha real y solo agrega
                                ruido visual a la fila. */}
                            {streak >= 2 && (
                              <span
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                                style={{ background: "var(--accent-soft)", color: "var(--accent-yellow, var(--accent))" }}
                                title={`Racha de ${streak} días seguidos`}
                              >
                                <LightningIcon />
                                {streak}
                              </span>
                            )}
                          </div>
                        </td>
                        {days.map((date) => {
                          const countable = isDateCountableForHabit(habit, date);
                          const isToday = date === today;
                          const isClosed = isDateLockedForHabit(moment, date, today);
                          return (
                            <td
                              key={date}
                              className="border-b p-1 text-center"
                              style={{
                                background: "var(--surface)",
                                borderColor: "var(--border)",
                                boxShadow: isToday ? "inset 0 0 0 2px var(--text)" : undefined,
                              }}
                            >
                              {countable ? (
                                <StatusCell
                                  status={effectiveStatus(habit.id, date)}
                                  locked={isClosed}
                                  onToggle={() => handleToggle(habit.id, date)}
                                  onOpenNaMenu={(x, y) =>
                                    setNaMenu({ habitId: habit.id, date, x, y })
                                  }
                                />
                              ) : (
                                <span
                                  style={{ color: "var(--text-2)", opacity: 0.4 }}
                                  title={
                                    date >= habit.createdAt.slice(0, 10)
                                      ? "No aplica este día de la semana"
                                      : undefined
                                  }
                                  aria-hidden
                                >
                                  ·
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td
                          className="font-mono-num sticky right-0 z-10 border-b p-2 text-center text-xs font-semibold"
                          style={{
                            background: "var(--surface-solid, var(--surface))",
                            borderColor: "var(--border)",
                            color: "var(--text)",
                          }}
                        >
                          {formatPercent(habitRates.get(habit.id) ?? 0)}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td
                className="sticky left-0 z-10 border-t p-2 text-xs font-semibold"
                style={{ background: "var(--surface-solid, var(--surface))", borderColor: "var(--border)", color: "var(--text)" }}
              >
                % cumplimiento
              </td>
              {days.map((date) => (
                <td
                  key={date}
                  className="font-mono-num border-t p-1 text-center text-xs font-semibold"
                  style={{
                    background: "var(--surface)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                    boxShadow: date === today ? "inset 0 0 0 2px var(--text)" : undefined,
                  }}
                >
                  {formatPercent(dayRates.get(date) ?? 0)}
                </td>
              ))}
              <td
                className="sticky right-0 z-10 border-t p-2"
                style={{ background: "var(--surface-solid, var(--surface))", borderColor: "var(--border)" }}
              />
            </tr>
          </tfoot>
        </table>
      </div>
      </div>

      {/* Celular: tarjetas (mockups 19-19d) en vez de la tabla de arriba. */}
      <div className="flex flex-col gap-4 md:hidden">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold" style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif", color: "var(--text)" }}>
            Seguimiento
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate((d) => addDaysISO(d, -1))}
              aria-label="Día anterior"
              className="flex h-9 w-9 items-center justify-center rounded-full border text-base font-bold"
              style={{ borderColor: "var(--border)", color: "var(--text)" }}
            >
              ‹
            </button>
            <span className="text-sm font-semibold whitespace-nowrap" style={{ color: "var(--text)" }}>
              {formatHeaderDate(selectedDate)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate((d) => addDaysISO(d, 1))}
              aria-label="Día siguiente"
              className="flex h-9 w-9 items-center justify-center rounded-full border text-base font-bold"
              style={{ borderColor: "var(--border)", color: "var(--text)" }}
            >
              ›
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          {weekDates.map((date) => {
            const dayStats = impulseStatsForDate(habits, date, effectiveStatus);
            const isSelected = date === selectedDate;
            const isToday = date === today;
            const isFuture = date > today;
            const [, , dayNum] = date.split("-");
            const ringColor = coreStateForPercent(dayStats.percent).color;
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelectedDate(date)}
                className="flex flex-col items-center gap-1"
                aria-label={`${WEEKDAY_SHORT[new Date(date).getDay()]} ${Number(dayNum)}, ${dayStats.percent}% cumplido`}
                aria-pressed={isSelected}
              >
                <span
                  className="relative flex h-[34px] w-[34px] items-center justify-center rounded-full text-xs font-bold"
                  style={{
                    background: isFuture
                      ? "transparent"
                      : `conic-gradient(${ringColor} ${dayStats.percent}%, rgba(255,255,255,.12) 0)`,
                    border: isFuture ? "2px dashed rgba(255,255,255,.25)" : isSelected ? "2px solid #ffffff" : "2px solid transparent",
                    color: "var(--text)",
                  }}
                >
                  <span
                    className="flex h-[26px] w-[26px] items-center justify-center rounded-full"
                    style={{ background: isToday ? "#0c192e" : "var(--bg)" }}
                  >
                    {Number(dayNum)}
                  </span>
                </span>
                <span className="text-[10px] font-semibold" style={{ color: "var(--text-2)" }}>
                  {WEEKDAY_LETTERS[new Date(date).getDay()]}
                </span>
              </button>
            );
          })}
        </div>

        <div
          className={`flex items-center gap-4 rounded-[22px] p-4 ${ringPulsing ? "ring-pulse" : ""}`}
          style={{ background: "linear-gradient(135deg, rgba(34,211,238,.1), rgba(34,211,238,.02))", border: "1px solid rgba(34,211,238,.22)" }}
        >
          <span
            className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center rounded-full"
            style={{
              background: `conic-gradient(${coreState.color} ${neuralStats.percent}%, rgba(255,255,255,.1) 0)`,
              boxShadow: coreState.glow ? `0 0 22px ${coreState.color}88` : undefined,
            }}
          >
            <span className="flex h-[68px] w-[68px] flex-col items-center justify-center rounded-full" style={{ background: "#0B0F28" }}>
              <span className="font-display text-lg font-bold" style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif", color: "var(--text)" }}>
                {neuralStats.percent}%
              </span>
              <span className="text-[9px] font-bold tracking-wide" style={{ color: coreState.color }}>
                {coreState.label}
              </span>
            </span>
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {neuralStats.doneHabits} de {neuralStats.totalHabits} hábitos
            </span>
            <span className="text-xs" style={{ color: "var(--text-2)" }}>
              {neuralStats.earnedImpulses} de {neuralStats.totalImpulses} impulsos
            </span>
            <span className="mt-1 text-xs font-semibold" style={{ color: "#22D3EE" }}>
              {stateMessage ?? "Núcleo pleno. Hoy cumpliste todo."}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span style={{ color: "var(--text-2)" }}>Toca para marcar</span>
          <span className="flex items-center gap-2.5 font-semibold" style={{ color: "var(--text-2)" }}>
            <span style={{ color: NEURAL_PRIORITY_COLORS.ALTA }}>●●● +3</span>
            <span>·</span>
            <span style={{ color: NEURAL_PRIORITY_COLORS.MEDIA }}>●● +2</span>
            <span>·</span>
            <span style={{ color: NEURAL_PRIORITY_COLORS.BAJA }}>● +1</span>
          </span>
        </div>

        {momentGroups.map(({ moment, habits: momentHabits, doneCount, isComplete }) => {
          const collapsed = collapsedMoments[moment] ?? false;
          return (
            <div key={moment} className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setCollapsedMoments((prev) => ({ ...prev, [moment]: !collapsed }))}
                className="flex items-center justify-between py-1"
                aria-expanded={!collapsed}
              >
                <span
                  className="text-[13px] font-bold tracking-[0.08em] uppercase"
                  style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif", color: "#C4B5FD" }}
                >
                  {HABIT_MOMENT_LABELS[moment]}
                </span>
                <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: isComplete ? "#FDE68A" : "var(--text-2)" }}>
                  {isComplete ? "✓ Completo" : `${doneCount}/${momentHabits.length}`}
                  <span style={{ transform: collapsed ? "rotate(-90deg)" : undefined, display: "inline-block", transition: "transform 200ms" }}>
                    ⌄
                  </span>
                </span>
              </button>

              {!collapsed && (
                <div className="flex flex-col gap-2">
                  {momentHabits.map((habit) => (
                    <MobileHabitRow
                      key={habit.id}
                      habit={habit}
                      done={effectiveStatus(habit.id, selectedDate) === "DONE"}
                      locked={isDateLockedForHabit(moment, selectedDate, today)}
                      onToggle={() => handleToggleMobile(habit.id)}
                      onOpenDetail={() => setDetailHabitId(habit.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {naMenu && (
        <NaMenu
          x={naMenu.x}
          y={naMenu.y}
          onSelect={() => handleSetNA(naMenu.habitId, naMenu.date)}
          onDismiss={() => setNaMenu(null)}
        />
      )}

      {applyModal && (
        <ApplyLearningModal
          habitId={applyModal.habitId}
          habitName={applyModal.habitName}
          habitCategory={applyModal.habitCategory}
          learning={applyModal.learning}
          onClose={() => setPendingApplyHabitId(undefined)}
        />
      )}

      {detailCatalogHabit && <HabitDetailPanel habit={detailCatalogHabit} onClose={() => setDetailHabitId(null)} />}
    </div>
  );
}

function MobileHabitRow({
  habit,
  done,
  locked,
  onToggle,
  onOpenDetail,
}: {
  habit: Habit;
  done: boolean;
  locked: boolean;
  onToggle: () => void;
  onOpenDetail: () => void;
}) {
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const [justMarked, setJustMarked] = useState(false);
  const previousDone = useRef(done);

  useEffect(() => {
    if (!previousDone.current && done) {
      setJustMarked(true);
      const t = window.setTimeout(() => setJustMarked(false), 900);
      previousDone.current = done;
      return () => window.clearTimeout(t);
    }
    previousDone.current = done;
  }, [done]);

  const area = AREA_OF_CATEGORY[habit.category];
  const areaColor = BRAIN_AREA_COLOR[area];
  const points = NEURAL_IMPULSE_POINTS[habit.priority];
  const priorityColor = NEURAL_PRIORITY_COLORS[habit.priority];

  function clearLongPressTimer() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  function handlePointerDown() {
    if (locked) return;
    longPressTriggered.current = false;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      onOpenDetail();
    }, 500);
  }

  function handlePointerUp(e: React.SyntheticEvent) {
    clearLongPressTimer();
    if (longPressTriggered.current) {
      e.preventDefault();
    }
  }

  function handleClick() {
    if (locked) return;
    if (longPressTriggered.current) {
      longPressTriggered.current = false;
      return;
    }
    onToggle();
  }

  return (
    <button
      type="button"
      disabled={locked}
      onClick={handleClick}
      onTouchStart={handlePointerDown}
      onTouchEnd={handlePointerUp}
      onTouchCancel={clearLongPressTimer}
      onTouchMove={clearLongPressTimer}
      onMouseDown={handlePointerDown}
      onMouseUp={handlePointerUp}
      onMouseLeave={clearLongPressTimer}
      aria-pressed={done}
      aria-label={`${habit.name}. Estado: ${done ? "cumplido" : "pendiente"}. ${points} impulso${points === 1 ? "" : "s"}.`}
      className="relative flex min-h-[62px] w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors"
      style={{
        background: done ? `linear-gradient(135deg, ${areaColor}22, rgba(255,255,255,.02))` : "rgba(255,255,255,.035)",
        borderColor: done ? `${areaColor}55` : "rgba(255,255,255,.08)",
      }}
    >
      {justMarked && (
        <span
          className="rise-fade-out absolute top-1 right-3 text-sm font-bold"
          style={{ color: "#22D3EE" }}
          aria-hidden
        >
          +{points}
        </span>
      )}

      <span
        className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border-2 transition-all"
        style={{
          borderColor: areaColor,
          background: done ? areaColor : "transparent",
          boxShadow: done ? `0 0 10px ${areaColor}99` : undefined,
        }}
        aria-hidden
      >
        {done && <span style={{ color: "#070B1F", fontSize: 14, fontWeight: 700 }}>✓</span>}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold" style={{ color: done ? NEURAL_TEXT_SECONDARY : "var(--text)" }}>
          {habit.name}
        </span>
        <span className="flex items-center gap-1.5 text-xs">
          <span style={{ color: areaColor }}>{BRAIN_AREA_LABEL[area]}</span>
          <span style={{ color: priorityColor }}>{"●".repeat(points)}</span>
        </span>
      </div>

      <span
        className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold"
        style={{ background: done ? "#22D3EE" : "rgba(255,255,255,.08)", color: done ? "#070B1F" : "var(--text-2)" }}
      >
        +{points}
      </span>
    </button>
  );
}

function StatusCell({
  status,
  locked,
  onToggle,
  onOpenNaMenu,
}: {
  status: LogStatus;
  locked: boolean;
  onToggle: () => void;
  onOpenNaMenu: (x: number, y: number) => void;
}) {
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const previousStatus = useRef(status);
  const [celebrating, setCelebrating] = useState(false);

  // Refuerzo positivo inmediato al pasar a DONE (clic propio o revertido por
  // el servidor tras una respuesta): un "pop" del círculo + un halo que se
  // expande y desvanece (clases `cell-pop`/`cell-burst`, definidas en
  // index.css con soporte para `prefers-reduced-motion`). Se dispara en un
  // efecto atado al valor de `status`, no al evento de clic, para que
  // también se vea si el estado cambia por otra vía (ej. otra pestaña).
  useEffect(() => {
    if (previousStatus.current !== "DONE" && status === "DONE") {
      setCelebrating(true);
      const timeout = window.setTimeout(() => setCelebrating(false), 600);
      previousStatus.current = status;
      return () => window.clearTimeout(timeout);
    }
    previousStatus.current = status;
  }, [status]);

  function clearLongPressTimer() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  function handleTouchStart(e: React.TouchEvent<HTMLButtonElement>) {
    if (locked) return;
    longPressTriggered.current = false;
    const touch = e.touches[0];
    const x = touch.clientX;
    const y = touch.clientY;
    longPressTimer.current = window.setTimeout(() => {
      longPressTriggered.current = true;
      onOpenNaMenu(x, y);
    }, 500);
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLButtonElement>) {
    clearLongPressTimer();
    if (longPressTriggered.current) {
      // Evita el click "fantasma" que el navegador dispara tras un
      // long-press en móvil, que de otro modo alternaría PENDING⇄DONE justo
      // después de abrir el menú de "no aplica".
      e.preventDefault();
    }
  }

  function handleClick() {
    if (locked) return;
    if (longPressTriggered.current) {
      longPressTriggered.current = false;
      return;
    }
    onToggle();
  }

  function handleContextMenu(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    if (locked) return;
    onOpenNaMenu(e.clientX, e.clientY);
  }

  return (
    <span className="relative mx-auto flex h-8 w-8 items-center justify-center">
      {celebrating && <span className="cell-burst" aria-hidden />}
      <button
        type="button"
        disabled={locked}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={clearLongPressTimer}
        onTouchMove={clearLongPressTimer}
        title={locked ? "Día cerrado: ya no se puede modificar" : undefined}
        aria-label={
          locked
            ? `Estado: ${statusLabel(status)}. Día cerrado, no se puede modificar.`
            : `Estado: ${statusLabel(status)}. Clic para alternar cumplido/pendiente.`
        }
        className={`relative flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-bold leading-none transition-transform sm:h-8 sm:w-8 ${celebrating ? "cell-pop" : ""} ${locked ? "cursor-default" : "hover:scale-110 active:scale-95"} ${statusStyles(status)}`}
      >
        {status === "DONE" ? "✓" : status === "NA" ? "—" : "–"}
      </button>
    </span>
  );
}

function statusLabel(status: LogStatus): string {
  if (status === "DONE") return "cumplido";
  if (status === "NA") return "no aplica";
  return "pendiente";
}

function statusStyles(status: LogStatus): string {
  switch (status) {
    case "DONE":
      return "border-transparent bg-[var(--accent-success,#10D99A)] text-white shadow-[0_2px_10px_rgba(16,217,154,0.45)]";
    case "NA":
      return "border-black/20 bg-black/15 text-black/50";
    default:
      return "border-black/40 bg-white/40 text-black/50";
  }
}

function NaMenu({
  x,
  y,
  onSelect,
  onDismiss,
}: {
  x: number;
  y: number;
  onSelect: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    // Solo se escucha "click" (no "contextmenu"): así, right-clickear otra
    // celda mientras el menú está abierto simplemente lo reposiciona en un
    // único setState, en vez de competir con este listener por cerrarlo.
    window.addEventListener("click", onDismiss);
    return () => window.removeEventListener("click", onDismiss);
  }, [onDismiss]);

  return (
    <div
      className="fixed z-30 rounded-md border p-1 text-sm shadow-lg"
      style={{ top: y, left: x, background: "var(--surface)", borderColor: "var(--border)" }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onSelect}
        className="whitespace-nowrap rounded px-2 py-1 text-left"
        style={{ color: "var(--text)" }}
      >
        Marcar como no aplica
      </button>
    </div>
  );
}
