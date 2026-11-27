/**
 * Helpers de dates en HEURE LOCALE (jamais de toISOString pour les dates
 * affichées : un « Z » décalerait le jour). Les clés de stockage (planning,
 * journal) sont des chaînes yyyy-MM-dd locales.
 */

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const MOIS = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];

/** Date -> "yyyy-MM-dd" en heure locale. */
export function isoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const j = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${j}`;
}

/** "yyyy-MM-dd" -> Date locale (minuit). */
export function depuisISO(iso: string): Date {
  const [y, m, j] = iso.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, j ?? 1);
}

export function aujourdhuiISO(): string {
  return isoLocal(new Date());
}

/** Lundi (00:00 locale) de la semaine contenant `d`. */
export function lundiDeLaSemaine(d: Date): Date {
  const copie = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const jour = (copie.getDay() + 6) % 7; // lundi = 0, dimanche = 6
  copie.setDate(copie.getDate() - jour);
  return copie;
}

export function ajouterJours(d: Date, n: number): Date {
  const copie = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copie.setDate(copie.getDate() + n);
  return copie;
}

/** "2026-11-30" -> "lun. 30 nov." */
export function formaterJourCourt(iso: string): string {
  const d = depuisISO(iso);
  return `${JOURS[(d.getDay() + 6) % 7].slice(0, 3)}. ${d.getDate()} ${MOIS[d.getMonth()]}`;
}

/** "2026-11-30" -> "lundi 30 novembre 2026". */
export function formaterDateLong(iso: string): string {
  return depuisISO(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
