import type { Recette } from "../types.ts";

/** Durée totale d'une recette en minutes (préparation + cuisson + repos). */
export function dureeTotale(r: Recette): number {
  return r.duree_preparation + r.duree_cuisson + r.temps_repos;
}

/**
 * Formate une durée exprimée en minutes en une chaîne lisible :
 *  0   -> "—"
 *  45  -> "45 min"
 *  60  -> "1 h"
 *  90  -> "1 h 30"
 *  150 -> "2 h 30"
 */
export function formaterDuree(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m}`;
}

/** Durée totale prépa + cuisson + repos, formatée. */
export function formaterDureeTotale(
  preparation: number,
  cuisson: number,
  repos: number,
): string {
  return formaterDuree(preparation + cuisson + repos);
}

/** Formate une quantité d'ingrédient, virgule française, « à volonté » si null. */
export function formaterQuantite(quantite: number | null, unite: string): string {
  if (quantite === null) return "à volonté";
  const nombre = String(quantite).replace(".", ",");
  return unite ? `${nombre} ${unite}` : nombre;
}