import type { Recette } from "../types.ts";

export type Tirage = {
  recette: Recette;
  raison: string;
};

function dureeTotale(r: Recette): number {
  return r.duree_preparation + r.duree_cuisson + r.temps_repos;
}

function moisDepuis(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const jours = (Date.now() - t) / 86_400_000;
  return Math.floor(jours / 30);
}

function phraseAnciennete(iso: string | null): string {
  const mois = moisDepuis(iso);
  if (mois === null) return "jamais faite";
  if (mois <= 0) return "faite récemment";
  if (mois === 1) return "faite il y a 1 mois";
  return `faite il y a ${mois} mois`;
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
export function proposer(recettes: Recette[], minutesDispo: number): Tirage[] {
  if (recettes.length === 0) return [];

  const tenant = recettes.filter((r) => dureeTotale(r) <= minutesDispo);
  const pool = tenant.length > 0 ? tenant : [...recettes].sort((a, b) => dureeTotale(a) - dureeTotale(b));
  const repli = tenant.length === 0;

  const tries = [...pool].sort((a, b) => {
    const ma = moisDepuis(a.derniere_fois);
    const mb = moisDepuis(b.derniere_fois);
    // jamais faite (null) = priorité maximale
    const ra = ma === null ? Infinity : ma;
    const rb = mb === null ? Infinity : mb;
    if (rb !== ra) return rb - ra;
    return dureeTotale(a) - dureeTotale(b);
  });

  return tries.slice(0, 3).map((r) => {
    const duree = dureeTotale(r);
    const tps = `${duree} min`;
    const ancien = phraseAnciennete(r.derniere_fois);
    const raison = repli
      ? `rien ne tient en ${minutesDispo} min, mais c'est la plus rapide (${tps}) et ${ancien}`
      : `${minutesDispo} min dispo, elle prend ${tps} et elle est ${ancien}`;
    return { recette: r, raison };
  });
}