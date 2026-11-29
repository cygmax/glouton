/**
 * Helpers de dates en HEURE LOCALE (jamais de toISOString pour les dates
 * affichées : un « Z » décalerait le jour). Les clés de stockage (planning,
 * journal) sont des chaînes yyyy-MM-dd locales.
 */

const DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const MONTHS = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];

/** Date -> "yyyy-MM-dd" en heure locale. */
export function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const j = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${j}`;
}

/** "yyyy-MM-dd" -> Date locale (minuit). */
export function fromISO(iso: string): Date {
  const [y, m, j] = iso.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, j ?? 1);
}

export function todayISO(): string {
  return toLocalISO(new Date());
}

/** Lundi (00:00 locale) de la semaine contenant `d`. */
export function mondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const jour = (copy.getDay() + 6) % 7; // lundi = 0, dimanche = 6
  copy.setDate(copy.getDate() - jour);
  return copy;
}

export function addDays(d: Date, n: number): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() + n);
  return copy;
}

/** "2026-11-30" -> "lun. 30 nov." */
export function formatShortWeekday(iso: string): string {
  const d = fromISO(iso);
  return `${DAYS[(d.getDay() + 6) % 7].slice(0, 3)}. ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "2026-11-30" -> "lundi 30 novembre 2026". */
export function formatLongDate(iso: string): string {
  return fromISO(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
