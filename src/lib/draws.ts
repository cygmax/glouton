import type { Recipe } from "../types.ts";
import { totalDuration } from "./format.ts";

export type Draw = {
  recipe: Recipe;
  reason: string;
};

function monthsSince(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const days = (Date.now() - t) / 86_400_000;
  return Math.floor(days / 30);
}

function agePhrase(iso: string | null): string {
  const month = monthsSince(iso);
  if (month === null) return "jamais faite";
  if (month <= 0) return "faite récemment";
  if (month === 1) return "faite il y a 1 mois";
  return `faite il y a ${month} mois`;
}

/**
 * Propose 1 à 3 recettes selon le temps disponible et la priorité
 * donnée à ce qui n'a pas été fait récemment.
 *
 * Règles :
 *  - ne retient que les recettes dont la durée TOTALE tient dans `minutesDispo` ;
 *  - si aucune ne tient, retombe sur les plus rapides quand même (et on le dit) ;
 *  - trie par ancienneté (jamais faite / la plus ancienne d'abord) puis par durée ;
 *  - renvoie toujours une raison explicable pour chacune.
 */
export function suggest(recipes: Recipe[], availableMinutes: number): Draw[] {
  if (recipes.length === 0) return [];

  const tenant = recipes.filter((r) => totalDuration(r) <= availableMinutes);
  const pool = tenant.length > 0 ? tenant : [...recipes].sort((a, b) => totalDuration(a) - totalDuration(b));
  const fallback = tenant.length === 0;

  const tries = [...pool].sort((a, b) => {
    const ma = monthsSince(a.last_made_at);
    const mb = monthsSince(b.last_made_at);
    // jamais faite (null) = priorité maximale
    const ra = ma === null ? Infinity : ma;
    const rb = mb === null ? Infinity : mb;
    if (rb !== ra) return rb - ra;
    return totalDuration(a) - totalDuration(b);
  });

  return tries.slice(0, 3).map((r) => {
    const duration = totalDuration(r);
    const elapsed = `${duration} min`;
    const old = agePhrase(r.last_made_at);
    const reason = fallback
      ? `rien ne tient en ${availableMinutes} min, mais c'est la plus rapide (${elapsed}) et ${old}`
      : `${availableMinutes} min dispo, elle prend ${elapsed} et elle est ${old}`;
    return { recipe: r, reason };
  });
}