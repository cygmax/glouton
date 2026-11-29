import type { Recipe } from "../types.ts";

/** Durée totale d'une recette en minutes (préparation + cuisson + repos). */
export function totalDuration(r: Recipe): number {
  return r.prep_time + r.cook_time + r.rest_time;
}

/**
 * Formate une durée exprimée en minutes en une chaîne lisible :
 *  0   -> "—"
 *  45  -> "45 min"
 *  60  -> "1 h"
 *  90  -> "1 h 30"
 *  150 -> "2 h 30"
 */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m}`;
}

/** Durée totale prépa + cuisson + repos, formatée. */
export function formatTotalDuration(
  prep: number,
  cook: number,
  rest: number,
): string {
  return formatDuration(prep + cook + rest);
}

/** Formate une quantité d'ingrédient, virgule française, « à volonté » si null. */
export function formatQuantity(quantity: number | null, unit: string): string {
  if (quantity === null) return "à volonté";
  const count = String(quantity).replace(".", ",");
  return unit ? `${count} ${unit}` : count;
}