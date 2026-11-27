import type { Categorie, Difficulte, Essai, Recette } from "../types.ts";
import { CATEGORIES, DIFFICULTES } from "../types.ts";
import { dureeTotale } from "./format.ts";
import { essaisParMois } from "./journal.ts";

export type Stats = {
  total: number;
  essaisTotal: number;
  favoris: number;
  dureeTotaleMinutes: number;
  parCategorie: { value: Categorie; label: string; compte: number }[];
  parDifficulte: { difficulte: Difficulte; compte: number }[];
  plusCuisinees: Recette[];
  jamaisFaites: Recette[];
  parMois: { mois: string; label: string; compte: number }[];
};

/** Toutes les statistiques du carnet, calculées depuis les recettes + le journal. */
export function calculerStats(recettes: Recette[], journal: Essai[]): Stats {
  const parCategorie = CATEGORIES.map((c) => ({
    value: c.value,
    label: c.label,
    compte: recettes.filter((r) => r.categorie === c.value).length,
  })).sort((a, b) => b.compte - a.compte || a.label.localeCompare(b.label, "fr"));

  const parDifficulte = DIFFICULTES.map((d) => ({
    difficulte: d,
    compte: recettes.filter((r) => r.difficulte === d).length,
  }));

  const plusCuisinees = [...recettes]
    .filter((r) => r.essais > 0)
    .sort((a, b) => b.essais - a.essais || a.titre.localeCompare(b.titre, "fr"))
    .slice(0, 5);

  const jamaisFaites = recettes.filter((r) => r.essais === 0);

  return {
    total: recettes.length,
    essaisTotal: recettes.reduce((s, r) => s + r.essais, 0),
    favoris: recettes.filter((r) => r.favori).length,
    dureeTotaleMinutes: recettes.reduce((s, r) => s + dureeTotale(r), 0),
    parCategorie,
    parDifficulte,
    plusCuisinees,
    jamaisFaites,
    parMois: essaisParMois(journal),
  };
}
