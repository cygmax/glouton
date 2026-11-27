import type { Ingredient } from "../types.ts";
import { normaliser } from "./recherche.ts";

export type LigneCourses = {
  /** clé d'agrégation : nom normalisé + unité normalisée */
  cle: string;
  nom: string;
  unite: string;
  /** null = "à volonté" (au moins un ingrédient libre sur la ligne) */
  quantite: number | null;
  /** libellé prêt à afficher, arrondi */
  libelleQuantite: string;
};

/**
 * Agrège les ingrédients de plusieurs recettes (déjà mis à l'échelle).
 * Même nom + même unité → quantités additionnées.
 * Un ingrédient libre (quantite null) donne une ligne « à volonté ».
 */
export function agregerCourses(ingredients: Ingredient[]): LigneCourses[] {
  const map = new Map<string, LigneCourses>();
  for (const ing of ingredients) {
    const cle = `${normaliser(ing.nom.trim())}|${normaliser(ing.unite.trim())}`;
    const existant = map.get(cle);
    if (existant) {
      if (existant.quantite === null || ing.quantite === null) {
        existant.quantite = null;
      } else {
        existant.quantite = arrondi2(existant.quantite + ing.quantite);
      }
    } else {
      map.set(cle, {
        cle,
        nom: ing.nom.trim(),
        unite: ing.unite,
        quantite: ing.quantite,
        libelleQuantite: "",
      });
    }
  }
  const lignes = [...map.values()];
  for (const l of lignes) {
    l.libelleQuantite = l.quantite === null ? "à volonté" : `${nettoyer(l.quantite)}${l.unite ? " " + l.unite : ""}`;
  }
  return lignes;
}

function arrondi2(v: number): number {
  return Math.round(v * 100) / 100;
}

function nettoyer(v: number): string {
  return String(v).replace(".", ",");
}